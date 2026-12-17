package com.punjabibeats.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.punjabibeats.app.data.local.datastore.SettingsDataStore
import com.punjabibeats.app.data.update.AppUpdateManager
import com.punjabibeats.app.domain.model.Song
import com.punjabibeats.app.domain.repository.SongRepository
import com.punjabibeats.app.playback.MusicPlayerController
import com.punjabibeats.app.ui.PunjabiBeatsAppRoot
import com.punjabibeats.app.ui.theme.PunjabiBeatsTheme
import com.punjabibeats.app.ui.theme.pbThemeById
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.launch

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    @Inject lateinit var playerController: MusicPlayerController
    @Inject lateinit var settings: SettingsDataStore
    @Inject lateinit var songRepository: SongRepository
    @Inject lateinit var appUpdateManager: AppUpdateManager

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        requestNotificationPermissionIfNeeded()
        captureJamDeepLink(intent)
        handleSongDeepLink(intent)
        appUpdateManager.checkOnLaunch()
        setContent {
            val themeId by settings.themeId().collectAsStateWithLifecycle(initialValue = "sunset_glow")
            val themeMode by settings.themeMode().collectAsStateWithLifecycle(initialValue = "dark")
            val currentTheme = remember(themeId) { pbThemeById(themeId) }
            PunjabiBeatsTheme(theme = currentTheme, themeMode = themeMode) {
                PunjabiBeatsAppRoot(
                    playerController = playerController,
                    appUpdateManager = appUpdateManager,
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        appUpdateManager.onHostResumed()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        captureJamDeepLink(intent)
        handleSongDeepLink(intent)
    }

    /** punjabibeats://jam/ABC123 → queued so JamViewModel can auto-join. */
    private fun captureJamDeepLink(intent: Intent?) {
        val code = intent?.data
            ?.takeIf { it.scheme == "punjabibeats" && it.host == "jam" }
            ?.lastPathSegment
            ?.uppercase()
            ?: return
        lifecycleScope.launch { settings.savePendingJamCode(code) }
    }

    /** punjabibeats://song?id=...&title=...&artist=... or https://punjabibeats.app/song?... */
    private fun handleSongDeepLink(intent: Intent?) {
        val uri = intent?.data ?: return
        val isCustomSong = uri.scheme == "punjabibeats" && uri.host == "song"
        val isWebSong = uri.scheme == "https" && uri.host == "punjabibeats.app" && uri.path?.startsWith("/song") == true
        if (!isCustomSong && !isWebSong) return

        val id = uri.getQueryParameter("id").orEmpty()
        val title = uri.getQueryParameter("title").orEmpty()
        val artist = uri.getQueryParameter("artist").orEmpty()
        val artworkUrl = uri.getQueryParameter("artworkUrl")
        if (title.isBlank() && id.isBlank()) return

        lifecycleScope.launch {
            val query = "$title $artist".trim()
            val resolved = if (query.isNotEmpty()) {
                runCatching { songRepository.searchSongs(query, limit = 1) }
                    .getOrNull()
                    ?.firstOrNull()
            } else {
                null
            }
            val songToPlay = resolved ?: Song(
                id = id.ifBlank { "shared_${System.currentTimeMillis()}" },
                title = title.ifBlank { "Shared Song" },
                artist = artist.ifBlank { "Punjabi Beats" },
                artworkUrl = artworkUrl,
            )
            playerController.playQueue(listOf(songToPlay), 0)
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) return
        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
