package com.punjabibeats.app.ui.screens.radio

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.punjabibeats.app.core.util.runSuspendCatching
import com.punjabibeats.app.domain.model.Song
import com.punjabibeats.app.domain.repository.SongRepository
import com.punjabibeats.app.playback.MusicPlayerController
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class LiveRadioStation(
    val id: String,
    val name: String,
    val tagline: String,
    val frequency: String,
    val genre: String,
    val streamUrl: String,
)

data class RadioMix(
    val id: String,
    val title: String,
    val subtitle: String,
    val query: String,
    val emoji: String,
)

@HiltViewModel
class RadioViewModel @Inject constructor(
    private val songRepository: SongRepository,
) : ViewModel() {

    private val _events = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val events: SharedFlow<String> = _events.asSharedFlow()

    private val _loadingMixId = MutableStateFlow<String?>(null)
    val loadingMixId: StateFlow<String?> = _loadingMixId.asStateFlow()

    val liveStations: List<LiveRadioStation> = listOf(
        LiveRadioStation(
            id = "radio_punjabi_hits",
            name = "Punjabi Beats FM",
            tagline = "Non-stop trending Punjabi hits 24/7",
            frequency = "98.3 FM",
            genre = "Punjabi Hits",
            streamUrl = "https://stream.zeno.fm/0r0xa792kwzuv",
        ),
        LiveRadioStation(
            id = "radio_bhangra",
            name = "Bhangra Power Radio",
            tagline = "High-energy dhol & bhangra anthems",
            frequency = "101.5 FM",
            genre = "Bhangra",
            streamUrl = "https://stream.zeno.fm/f3wvbbqmdg8uv",
        ),
        LiveRadioStation(
            id = "radio_desi_hiphop",
            name = "Desi Hip-Hop Live",
            tagline = "Punjabi rap, drill & urban beats",
            frequency = "104.2 FM",
            genre = "Hip-Hop",
            streamUrl = "https://stream.zeno.fm/2y7f8z9qkwzuv",
        ),
        LiveRadioStation(
            id = "radio_sufi_classic",
            name = "Sufi & Retro Punjab",
            tagline = "Soulful Sufi, ghazals & golden classics",
            frequency = "92.7 FM",
            genre = "Sufi & Retro",
            streamUrl = "https://stream.zeno.fm/7x9k2m8qkwzuv",
        ),
    )

    val radioMixes: List<RadioMix> = listOf(
        RadioMix("mix_sidhu", "Sidhu Moose Wala Radio", "Legends never die • Hip-Hop & Folk", "Sidhu Moose Wala", "👑"),
        RadioMix("mix_diljit", "Diljit Dosanjh Radio", "Bhangra, pop & chartbusters", "Diljit Dosanjh", "🎤"),
        RadioMix("mix_ap", "AP Dhillon & Gurinder Gill", "Brown Munde • Late night synth", "AP Dhillon", "🌃"),
        RadioMix("mix_karan", "Karan Aujla Radio", "Geetan Di Machine • Hard bars", "Karan Aujla", "🔥"),
        RadioMix("mix_gedi", "Late Night Gedi", "Chill Punjabi & highway vibes", "Punjabi chill drive songs", "🚗"),
        RadioMix("mix_workout", "Bhangra Workout", "High BPM gym & bhangra bangers", "Punjabi gym workout songs", "💪"),
    )

    fun playLiveStation(
        station: LiveRadioStation,
        controller: MusicPlayerController,
        onOpenPlayer: () -> Unit,
    ) {
        val radioSong = Song(
            id = station.id,
            title = station.name,
            artist = "${station.frequency} • ${station.genre}",
            albumName = "Live Radio",
            durationMs = 0L,
            streamUrl = station.streamUrl,
        )
        controller.playQueue(listOf(radioSong), 0)
        onOpenPlayer()
    }

    fun playRadioMix(
        mix: RadioMix,
        controller: MusicPlayerController,
        onOpenPlayer: () -> Unit,
    ) {
        if (_loadingMixId.value != null) return
        viewModelScope.launch {
            _loadingMixId.value = mix.id
            try {
                val songs = runSuspendCatching {
                    songRepository.searchSongs(mix.query, limit = 20)
                }.getOrNull().orEmpty()

                if (songs.isEmpty()) {
                    _events.tryEmit("Could not load tracks for ${mix.title}")
                } else {
                    controller.playQueue(songs.shuffled(), 0)
                    onOpenPlayer()
                }
            } finally {
                _loadingMixId.value = null
            }
        }
    }
}
