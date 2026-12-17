package com.punjabibeats.app.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import com.punjabibeats.app.data.update.AppUpdateInfo
import com.punjabibeats.app.data.update.AppUpdateState
import com.punjabibeats.app.ui.theme.LocalPBTheme
import java.io.File
import java.util.Locale

@Composable
fun AppUpdateDialog(
    state: AppUpdateState,
    onStartDownload: (AppUpdateInfo) -> Unit,
    onOpenInstallSettings: () -> Unit,
    onInstallApk: (AppUpdateInfo, File) -> Unit,
    onDismiss: () -> Unit,
) {
    if (state is AppUpdateState.Idle) return
    val theme = LocalPBTheme.current
    val isDownloading = state is AppUpdateState.Downloading

    AlertDialog(
        onDismissRequest = { if (!isDownloading) onDismiss() },
        properties = DialogProperties(
            dismissOnBackPress = !isDownloading,
            dismissOnClickOutside = !isDownloading,
        ),
        containerColor = theme.surface,
        titleContentColor = theme.text,
        textContentColor = theme.muted,
        title = {
            val title = when (state) {
                is AppUpdateState.Available -> "Update Available (v${state.info.versionName})"
                is AppUpdateState.Downloading -> "Downloading Update…"
                is AppUpdateState.NeedsInstallPermission -> "Permission Required"
                is AppUpdateState.ReadyToInstall -> "Ready to Install"
                is AppUpdateState.Error -> "Update Failed"
                AppUpdateState.Idle -> ""
            }
            Text(text = title, fontWeight = FontWeight.SemiBold)
        },
        text = {
            when (state) {
                is AppUpdateState.Available -> {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 240.dp)
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val sizeLabel = formatBytes(state.info.sizeBytes)
                        Text(
                            text = if (sizeLabel != null) {
                                "A new version of Punjabi Beats is ready ($sizeLabel)."
                            } else {
                                "A new version of Punjabi Beats is ready."
                            },
                            color = theme.text,
                        )
                        if (state.info.releaseNotes.isNotBlank()) {
                            Text(
                                text = state.info.releaseNotes,
                                style = MaterialTheme.typography.bodySmall,
                                color = theme.muted,
                            )
                        }
                    }
                }

                is AppUpdateState.Downloading -> {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (state.totalBytes > 0L) {
                            LinearProgressIndicator(
                                progress = { state.progress },
                                modifier = Modifier.fillMaxWidth(),
                                color = theme.accent,
                                trackColor = theme.card,
                            )
                            val pct = (state.progress * 100).toInt()
                            val dl = formatBytes(state.downloadedBytes) ?: ""
                            val total = formatBytes(state.totalBytes) ?: ""
                            Text(text = "$pct%  •  $dl / $total")
                        } else {
                            LinearProgressIndicator(
                                modifier = Modifier.fillMaxWidth(),
                                color = theme.accent,
                                trackColor = theme.card,
                            )
                            Text(text = "Downloading v${state.info.versionName}…")
                        }
                    }
                }

                is AppUpdateState.NeedsInstallPermission -> {
                    Text(
                        text = "Allow Punjabi Beats to install apps from this source in Settings, then return here to install v${state.info.versionName}.",
                    )
                }

                is AppUpdateState.ReadyToInstall -> {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(text = "v${state.info.versionName} is downloaded and ready.")
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = "Tap Install Now if the Android installer did not open automatically.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }

                is AppUpdateState.Error -> {
                    Text(text = state.message)
                }

                AppUpdateState.Idle -> Unit
            }
        },
        confirmButton = {
            val buttonColors = ButtonDefaults.buttonColors(
                containerColor = theme.accent,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            )
            when (state) {
                is AppUpdateState.Available -> {
                    Button(onClick = { onStartDownload(state.info) }, colors = buttonColors) {
                        Text("Update")
                    }
                }
                is AppUpdateState.NeedsInstallPermission -> {
                    Button(onClick = onOpenInstallSettings, colors = buttonColors) {
                        Text("Open Settings")
                    }
                }
                is AppUpdateState.ReadyToInstall -> {
                    Button(
                        onClick = { onInstallApk(state.info, state.apkFile) },
                        colors = buttonColors,
                    ) {
                        Text("Install Now")
                    }
                }
                is AppUpdateState.Error -> {
                    Button(onClick = { onStartDownload(state.info) }, colors = buttonColors) {
                        Text("Retry")
                    }
                }
                is AppUpdateState.Downloading, AppUpdateState.Idle -> Unit
            }
        },
        dismissButton = {
            if (!isDownloading) {
                val label = when (state) {
                    is AppUpdateState.Available -> "Later"
                    is AppUpdateState.ReadyToInstall -> "Close"
                    else -> "Cancel"
                }
                TextButton(onClick = onDismiss) {
                    Text(text = label, color = theme.muted)
                }
            }
        },
    )
}

private fun formatBytes(bytes: Long): String? {
    if (bytes <= 0L) return null
    val mb = bytes / (1024.0 * 1024.0)
    return String.format(Locale.US, "%.1f MB", mb)
}
