package com.punjabibeats.app.ui.screens.library

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.punjabibeats.app.core.util.runSuspendCatching
import com.punjabibeats.app.core.util.userMessage
import com.punjabibeats.app.domain.model.Playlist
import com.punjabibeats.app.domain.model.Song
import com.punjabibeats.app.domain.repository.DownloadRepository
import com.punjabibeats.app.domain.repository.LibraryRepository
import com.punjabibeats.app.domain.repository.SongRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import java.net.HttpURLConnection
import java.net.URL
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch

data class LibraryUiState(
    val likedSongs: List<Song> = emptyList(),
    val playlists: List<Playlist> = emptyList(),
    val downloads: List<Song> = emptyList(),
    val downloadProgress: Map<String, Int> = emptyMap(),
)

@HiltViewModel
class LibraryViewModel @Inject constructor(
    private val libraryRepository: LibraryRepository,
    private val downloadRepository: DownloadRepository,
    private val songRepository: SongRepository,
) : ViewModel() {

    private val _events = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val events: SharedFlow<String> = _events.asSharedFlow()

    private val _localSongs = MutableStateFlow<List<Song>>(emptyList())
    val localSongs: StateFlow<List<Song>> = _localSongs.asStateFlow()

    private val _isScanningLocal = MutableStateFlow(false)
    val isScanningLocal: StateFlow<Boolean> = _isScanningLocal.asStateFlow()

    private val _isImportingSpotify = MutableStateFlow(false)
    val isImportingSpotify: StateFlow<Boolean> = _isImportingSpotify.asStateFlow()

    val uiState: StateFlow<LibraryUiState> = combine(
        libraryRepository.observeLikedSongs(),
        libraryRepository.observePlaylists(),
        downloadRepository.observeDownloads(),
        downloadRepository.observeProgress(),
    ) { liked, playlists, downloads, progress ->
        LibraryUiState(
            likedSongs = liked,
            playlists = playlists,
            downloads = downloads,
            downloadProgress = progress,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), LibraryUiState())

    fun toggleLike(song: Song) {
        viewModelScope.launch {
            runSuspendCatching { libraryRepository.toggleLike(song) }
        }
    }

    fun createPlaylist(name: String, onCreated: (Playlist) -> Unit = {}) {
        viewModelScope.launch {
            runSuspendCatching { libraryRepository.createPlaylist(name) }
                .onSuccess { playlist -> onCreated(playlist) }
                .onFailure { _events.tryEmit(it.userMessage()) }
        }
    }

    fun deletePlaylist(playlistId: String) {
        viewModelScope.launch {
            runSuspendCatching { libraryRepository.deletePlaylist(playlistId) }
                .onFailure { _events.tryEmit(it.userMessage()) }
        }
    }

    fun addToPlaylist(playlistId: String, song: Song) {
        viewModelScope.launch {
            runSuspendCatching { libraryRepository.addToPlaylist(playlistId, song) }
                .onSuccess { _events.tryEmit("Added to playlist") }
                .onFailure { _events.tryEmit(it.userMessage()) }
        }
    }

    fun observePlaylistSongs(playlistId: String): Flow<List<Song>> =
        libraryRepository.observePlaylistSongs(playlistId)

    fun removeFromPlaylist(playlistId: String, songId: String) {
        viewModelScope.launch {
            runSuspendCatching { libraryRepository.removeFromPlaylist(playlistId, songId) }
                .onFailure { _events.tryEmit(it.userMessage()) }
        }
    }

    fun downloadSong(song: Song) {
        viewModelScope.launch {
            _events.tryEmit("Downloading \"${song.title}\"…")
            runSuspendCatching { downloadRepository.download(song) }
                .onSuccess { _events.tryEmit("Saved offline: ${song.title}") }
                .onFailure { _events.tryEmit(it.userMessage()) }
        }
    }

    fun removeDownload(song: Song) {
        viewModelScope.launch {
            runSuspendCatching { downloadRepository.remove(song.id) }
                .onSuccess { _events.tryEmit("Removed from offline") }
                .onFailure { _events.tryEmit(it.userMessage()) }
        }
    }

    private var scanJob: kotlinx.coroutines.Job? = null

    fun scanLocalSongs(context: android.content.Context) {
        if (_isScanningLocal.value) return
        val appContext = context.applicationContext
        scanJob?.cancel()
        scanJob = viewModelScope.launch {
            _isScanningLocal.value = true
            try {
                val songs = com.punjabibeats.app.data.local.LocalMusicScanner.scanLocalAudio(appContext)
                _localSongs.value = songs
                if (songs.isNotEmpty()) {
                    _events.tryEmit("Found ${songs.size} local tracks on device")
                }
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                _events.tryEmit("Could not scan device music: ${e.message}")
            } finally {
                _isScanningLocal.value = false
            }
        }
    }

    fun importSpotifyPlaylist(url: String) {
        val playlistId = Regex("(?:playlist[/:])([a-zA-Z0-9]+)").find(url.trim())?.groupValues?.getOrNull(1)
        if (playlistId.isNullOrBlank()) {
            _events.tryEmit("Invalid Spotify playlist link")
            return
        }
        if (_isImportingSpotify.value) return
        viewModelScope.launch {
            _isImportingSpotify.value = true
            try {
                val (name, tracks) = kotlinx.coroutines.withContext(Dispatchers.IO) {
                    val conn = (URL("https://open.spotify.com/embed/playlist/$playlistId").openConnection() as HttpURLConnection).apply {
                        connectTimeout = 10_000
                        readTimeout = 10_000
                        setRequestProperty("User-Agent", "Mozilla/5.0")
                    }
                    val html = conn.inputStream.bufferedReader().use { it.readText() }
                    conn.disconnect()
                    parseSpotifyEmbed(html)
                }
                if (tracks.isEmpty()) {
                    _events.tryEmit("No tracks found in Spotify playlist")
                    return@launch
                }
                val created = libraryRepository.createPlaylist(name.ifBlank { "Spotify Import" })
                var addedCount = 0
                for ((title, artist) in tracks.take(50)) {
                    val query = "$title $artist".trim()
                    val match = runSuspendCatching { songRepository.searchSongs(query, limit = 1) }
                        .getOrNull()
                        ?.firstOrNull()
                    if (match != null) {
                        runSuspendCatching { libraryRepository.addToPlaylist(created.id, match) }
                        addedCount++
                    }
                }
                _events.tryEmit("Imported \"${created.name}\" ($addedCount/${tracks.size.coerceAtMost(50)} songs)")
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                _events.tryEmit("Spotify import failed: ${e.message ?: "Unknown error"}")
            } finally {
                _isImportingSpotify.value = false
            }
        }
    }

    private fun parseSpotifyEmbed(html: String): Pair<String, List<Pair<String, String>>> {
        val nextDataMatch = Regex("<script id=\"__NEXT_DATA__\"[^>]*>(.*?)</script>", RegexOption.DOT_MATCHES_ALL)
            .find(html)
            ?.groupValues
            ?.getOrNull(1)
            ?: return "Spotify Import" to emptyList()

        val root = org.json.JSONObject(nextDataMatch)
        val entity = root.optJSONObject("props")
            ?.optJSONObject("pageProps")
            ?.optJSONObject("state")
            ?.optJSONObject("data")
            ?.optJSONObject("entity")
            ?: return "Spotify Import" to emptyList()

        val playlistName = entity.optString("name", "Spotify Import")
        val trackList = entity.optJSONArray("trackList") ?: return playlistName to emptyList()
        val tracks = mutableListOf<Pair<String, String>>()
        for (i in 0 until trackList.length()) {
            val item = trackList.optJSONObject(i) ?: continue
            val title = item.optString("title", "").trim()
            val subtitle = item.optString("subtitle", "").trim()
            if (title.isNotEmpty()) {
                tracks.add(title to subtitle)
            }
        }
        return playlistName to tracks
    }
}
