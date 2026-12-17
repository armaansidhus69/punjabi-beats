package com.punjabibeats.app.data.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.punjabibeats.app.BuildConfig
import com.punjabibeats.app.core.util.PbJson
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.io.FileOutputStream
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okhttp3.OkHttpClient
import okhttp3.Request

data class AppUpdateInfo(
    val versionName: String,
    val apkUrl: String,
    val apkName: String,
    val releaseNotes: String,
    val sizeBytes: Long,
)

sealed interface AppUpdateState {
    data object Idle : AppUpdateState
    data class Available(val info: AppUpdateInfo) : AppUpdateState
    data class Downloading(
        val info: AppUpdateInfo,
        val progress: Float,
        val downloadedBytes: Long,
        val totalBytes: Long,
    ) : AppUpdateState
    data class NeedsInstallPermission(val info: AppUpdateInfo, val apkFile: File) : AppUpdateState
    data class ReadyToInstall(val info: AppUpdateInfo, val apkFile: File) : AppUpdateState
    data class Error(val info: AppUpdateInfo, val message: String) : AppUpdateState
}

@Serializable
internal data class GitHubReleaseDto(
    @SerialName("tag_name") val tagName: String = "",
    val body: String = "",
    val draft: Boolean = false,
    val prerelease: Boolean = false,
    val assets: List<GitHubAssetDto> = emptyList(),
)

@Serializable
internal data class GitHubAssetDto(
    val name: String = "",
    val size: Long = 0L,
    @SerialName("browser_download_url") val browserDownloadUrl: String = "",
)

@Singleton
class AppUpdateManager @Inject constructor(
    @ApplicationContext private val context: Context,
    private val okHttpClient: OkHttpClient,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val _state = MutableStateFlow<AppUpdateState>(AppUpdateState.Idle)
    val state: StateFlow<AppUpdateState> = _state.asStateFlow()

    private var checkStarted = false
    private var downloadJob: Job? = null

    fun checkOnLaunch() {
        if (checkStarted) return
        checkStarted = true
        scope.launch { checkForUpdate() }
    }

    suspend fun checkForUpdate() {
        if (_state.value is AppUpdateState.Downloading) return
        val info = withContext(Dispatchers.IO) { fetchLatestRelease() } ?: return
        if (isNewerVersion(info.versionName, BuildConfig.VERSION_NAME)) {
            _state.value = AppUpdateState.Available(info)
        }
    }

    fun startDownload(info: AppUpdateInfo) {
        if (downloadJob?.isActive == true) return
        downloadJob = scope.launch {
            _state.value = AppUpdateState.Downloading(
                info = info,
                progress = 0f,
                downloadedBytes = 0L,
                totalBytes = info.sizeBytes,
            )
            val result = withContext(Dispatchers.IO) { downloadApk(info) }
            result.fold(
                onSuccess = { file -> installApk(info, file) },
                onFailure = { err ->
                    _state.value = AppUpdateState.Error(
                        info = info,
                        message = err.message ?: "Download failed. Please try again.",
                    )
                },
            )
        }
    }

    fun installApk(info: AppUpdateInfo, apkFile: File) {
        if (!apkFile.exists()) {
            _state.value = AppUpdateState.Error(info, "Downloaded APK not found.")
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()
        ) {
            _state.value = AppUpdateState.NeedsInstallPermission(info, apkFile)
            return
        }
        _state.value = AppUpdateState.ReadyToInstall(info, apkFile)
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile,
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, APK_MIME_TYPE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun openInstallPermissionSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val intent = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:${context.packageName}"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun onHostResumed() {
        val current = _state.value
        if (current is AppUpdateState.NeedsInstallPermission &&
            (Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
                context.packageManager.canRequestPackageInstalls())
        ) {
            installApk(current.info, current.apkFile)
        }
    }

    fun dismiss() {
        if (_state.value is AppUpdateState.Downloading) return
        _state.value = AppUpdateState.Idle
    }

    private fun fetchLatestRelease(): AppUpdateInfo? {
        return runCatching {
            val request = Request.Builder()
                .url(LATEST_RELEASE_URL)
                .header("Accept", "application/vnd.github+json")
                .build()
            okHttpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return null
                val body = response.body?.string() ?: return null
                val release = PbJson.json.decodeFromString<GitHubReleaseDto>(body)
                if (release.draft || release.prerelease) return null
                val apkAsset = release.assets.firstOrNull {
                    it.name.endsWith(".apk", ignoreCase = true) && it.browserDownloadUrl.isNotBlank()
                } ?: return null
                val cleanVersion = normalizeVersionTag(release.tagName)
                if (cleanVersion.isBlank()) return null
                AppUpdateInfo(
                    versionName = cleanVersion,
                    apkUrl = apkAsset.browserDownloadUrl,
                    apkName = apkAsset.name,
                    releaseNotes = release.body.trim(),
                    sizeBytes = apkAsset.size,
                )
            }
        }.getOrNull()
    }

    private fun downloadApk(info: AppUpdateInfo): Result<File> = runCatching {
        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        updatesDir.listFiles()?.forEach { it.delete() }

        val safeName = info.apkName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val tempFile = File(updatesDir, "$safeName.tmp")
        val targetFile = File(updatesDir, safeName)

        val request = Request.Builder().url(info.apkUrl).build()
        okHttpClient.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                error("Server returned HTTP ${response.code}")
            }
            val body = response.body ?: error("Empty download response")
            val total = body.contentLength().takeIf { it > 0L } ?: info.sizeBytes

            body.byteStream().use { input ->
                FileOutputStream(tempFile).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    var downloaded = 0L
                    var lastEmitMs = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        val now = System.currentTimeMillis()
                        if (now - lastEmitMs >= PROGRESS_EMIT_INTERVAL_MS) {
                            lastEmitMs = now
                            val progress = if (total > 0L) {
                                (downloaded.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                            } else {
                                0f
                            }
                            _state.value = AppUpdateState.Downloading(
                                info = info,
                                progress = progress,
                                downloadedBytes = downloaded,
                                totalBytes = total,
                            )
                        }
                    }
                    output.flush()
                }
            }
        }
        if (targetFile.exists()) targetFile.delete()
        if (!tempFile.renameTo(targetFile)) {
            error("Failed to finalize downloaded APK")
        }
        targetFile
    }

    companion object {
        private const val LATEST_RELEASE_URL =
            "https://api.github.com/repos/armaansidhus69/punjabi-beats-android/releases/latest"
        private const val APK_MIME_TYPE = "application/vnd.android.package-archive"
        private const val PROGRESS_EMIT_INTERVAL_MS = 100L
    }
}

internal fun normalizeVersionTag(tag: String): String =
    tag.trim().removePrefix("v").removePrefix("V")

internal fun isNewerVersion(remoteTag: String, currentVersion: String): Boolean {
    val remoteParts = parseVersionParts(remoteTag)
    val currentParts = parseVersionParts(currentVersion)
    if (remoteParts.isEmpty() || currentParts.isEmpty()) return false
    val maxLen = maxOf(remoteParts.size, currentParts.size)
    for (i in 0 until maxLen) {
        val r = remoteParts.getOrElse(i) { 0 }
        val c = currentParts.getOrElse(i) { 0 }
        if (r != c) return r > c
    }
    return false
}

private fun parseVersionParts(version: String): List<Int> {
    val core = normalizeVersionTag(version).substringBefore('-')
    if (core.isBlank()) return emptyList()
    return core.split('.').mapNotNull { it.trim().toIntOrNull() }
}
