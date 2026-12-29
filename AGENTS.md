# Punjabi Beats — AI Developer & Architecture Guide

**Punjabi Beats** is a cross-platform music streaming application (Android APK, Windows/Desktop Electron, and Web/GitHub Pages) built with **Expo (SDK 58) + React Native + TypeScript** using **Expo Router** and **Zustand**.

> **Important:** Do **not** write Java/Kotlin Android source code or manually rewrite `android/` unless explicitly asked for native Android build config. All app screens, UI, playback, and business logic live in `app/` and `src/` in TypeScript/TSX.

---

## 1. Tech Stack & Targets

- **Framework:** Expo `~58.1.2`, React `19.3.0`, React Native `0.88.2`, Expo Router `^58.0.35` (`expo-router/entry`).
- **State Management:** Zustand `^5.1.0` with AsyncStorage persistence (`src/store/asyncPersistStorage.ts` — coalesces queued writes to the latest value per key and supports an immediate web unload write). Player settings persist under `pb-player` (small, frequent writes), the playback session under `pb-session` (debounced, bounded to 2000 songs around the current track), and the last position under `pb-player-pos` via `src/store/playerSessionLogic.ts`.
- **Audio & Media:** `expo-audio`, `expo-image`, `expo-blur`, `expo-linear-gradient`, `react-native-svg`.
- **Auth & Realtime Jam:** `@supabase/supabase-js` + Supabase Edge Function (`supabase/functions/jam/index.ts` on Deno).
- **Desktop:** Electron (`electron/main.js`) + `electron-builder` (NSIS installer & portable `.exe`).
- **Web / Landing Page:** `docs/index.html` + exported web app via `expo export --platform web` (deployed via `.github/workflows/pages.yml`).
- **Android APK:** Built via GitHub Actions (`.github/workflows/android-release.yml`, `arm64-v8a` release APK with code/resource shrinking).

---

## 2. Directory Structure

```text
punjabi-beats-react/
├── app/                         # Expo Router screens (every file is a route)
│   ├── _layout.tsx              # Root layout, auth gate, MiniPlayer, NavDock, update popup, deep links
│   ├── +html.tsx                # Web HTML shell
│   ├── index.tsx                # Home screen
│   ├── explore.tsx              # Explore / discovery
│   ├── radio.tsx                # Live Punjabi FM & artist/mood radio mixes
│   ├── library.tsx              # Liked songs auto-playlist, custom playlists, downloads, Spotify/CSV import
│   ├── search.tsx               # Search + search history
│   ├── artist.tsx               # Artist profile, top songs, albums
│   ├── album.tsx                # Album detail & tracklist
│   ├── song.tsx                 # Deep-linked song handler + deepLinks.ts (song, jam, artist, album)
│   ├── lyrics.tsx               # Synced LRC & plain lyrics viewer
│   ├── jam.tsx                  # Listen Together (host/join Jam room over WebSocket)
│   ├── login.tsx                # Google Sign-In via Supabase OAuth
│   ├── settings.tsx             # Account/Sign Out, theme (light/dark/default), swipe-to-skip, audio/update/about
│   ├── auth/callback.tsx        # OAuth redirect callback handler
│   └── [...missing].tsx         # 404 / fallback route
├── src/
│   ├── api/                     # External APIs, matching, lyrics, update & Jam clients
│   ├── components/              # Reusable UI components & modals
│   │   └── player/              # Full-screen GlassPlayer & subcomponents
│   ├── store/                   # Zustand stores & pure state logic
│   └── theme/                   # Design tokens, glass/light/dark skins, fonts, layout, motion
├── electron/main.js             # Electron desktop entry point
├── supabase/functions/jam/      # Deno WebSocket Edge Function for Jam rooms
├── android/                     # Generated native Android Gradle project (do not hand-edit app logic here)
├── plugins/                     # Expo config plugins (withStopAudioWithTask.js)
├── docs/                        # GitHub Pages site
├── e2e/                         # Playwright E2E tests
└── .github/workflows/           # CI/CD: android-release.yml, pages.yml
```

---

## 3. Core Architecture & Key Files

### Playback & Queue (`src/store/player.ts`, `src/store/queueOrder.ts`)
- Central playback store (`usePlayer`) backed by `expo-audio`.
- **Sequential playback chain & debouncing:** `next()` and `prev()` are debounced (`SKIP_DEBOUNCE_MS = 220`); track loads (`startPlaybackWithFallback` -> `loadForCurrentBrowser` -> `load`) run sequentially via `playbackChain` with stale 4-second fallback timers cancelled. Async/native player calls are wrapped in `try/catch`.
- **Background/lifecycle reconnect:** Reconnects/rehydrates the audio service when returning from background without blocking the main thread.
- **Resume on reopen:** Settings persist in `pb-player`; the session (`current`, `queue`, `index`, `duration`, `from`, `preShuffle`) persists separately in `pb-session` (debounced writes, queues over 2000 songs windowed around the current track); the last position persists in `pb-player-pos` (throttled every 1s while playing, flushed on pause, scrub, song change, and background/pagehide). Reopening restores the song/queue (and the pre-shuffle order while shuffle is on, so shuffle can be undone after reopen) paused at the saved position (position within the last 5s starts from 0); manual scrubs keep showing the target for up to 3s until native confirms the seek; the restored position stays pending until native playback confirms the seek so fallback reloads re-seek, and it is never clobbered by reconnect/status ticks. If the user starts playback before async hydration finishes, hydration keeps the live session instead of overwriting it. Settings → Playback → **Auto-play when I reopen the app** (`resumeOnOpen`, default off) resumes automatically once connectivity is known; offline launches stay paused with an error and pressing play retries/refreshes the stream. Fetched fallback stream URLs are written back to the current song/queue. Pure validation/merge helpers live in `src/store/playerSessionLogic.ts`; corrupt or outdated saved data falls back to an empty session.
- **Swipe-away stop + native position snapshot (Android):** `plugins/withStopAudioWithTask.js` enforces the expo-audio playback service manifest attrs (`stopWithTask="false"`, `exported="false"`, `foregroundServiceType="mediaPlayback"`, Media3 `MediaSessionService` intent filter) and patches expo-audio's Kotlin sources: `AudioRecords.kt` `Metadata` gets an optional `songId` (passed from JS `metadataFor`), and `AudioControlsService` `onTaskRemoved()`/`onDestroy()` first write the exact native position (`{ v: 1, songId, position, savedAt, reason }`, where `reason` is `taskRemoved` on swipe-away or `destroy` on service teardown) to `filesDir/pb-native-resume.json` atomically, then stop the player, clear the media session, and remove the notification + lock-screen card. On JS restore, `restoreSessionAfterHydration()` reads and deletes that file (Android only, via `expo-file-system/legacy` `documentDirectory`) and prefers a matching `taskRemoved` native snapshot unconditionally (a JS flush racing with task removal can have a newer timestamp but a staler position) or a matching `destroy` snapshot when it is at least as new as the throttled `pb-player-pos`; the last-5s rule still applies. **Because Expo SDK 58 ships expo-audio as a prebuilt AAR, `package.json` must keep `"expo": { "autolinking": { "android": { "buildFromSource": ["expo-audio"] } } }`** — the plugin fails prebuild if it is missing (otherwise the Kotlin patches would be silently ignored). The plugin also throws during prebuild if expo-audio moves/changes the Kotlin files instead of failing silently, upgrades older V2/V3-patched files in place, and is idempotent; transform tests live in `src/store/__tests__/withStopAudioWithTask.test.ts`. Native source changes require re-running `npx expo prebuild --platform android --clean` before a local `expo run:android` build.
- **Stream resolution:** JioSaavn primary (`src/api/saavn.ts`) with InnerTubeX (`src/api/innertubex.ts`), engine fallback (`src/api/engineFallback.ts`), and Audius fallback.
- **Stream recovery / reconnection (`src/store/streamRecovery.ts`, `src/store/streamRecoveryLogic.ts`):** A `StreamRecoveryController` singleton (`getStreamRecoveryController()`) owns network-drop recovery so offline handling lives in one place. It snapshots the active track and the last **valid** position before a drop, distinguishes a transient network loss from a user pause via an explicit `shouldBePlaying` flag (an offline drop never overwrites user intent), retries with jittered exponential backoff (1s → 30s cap, 6 attempts, then a "tap play to retry" error), resets the ladder after 10s of sustained playback (`SUSTAINED_PLAYBACK_RESET_SEC`), and rebuilds through the store's `playSong()` so the queue/index window mapping stays intact rather than poking the playlist directly. Stall detection reads expo-audio's `isBuffering` field (not `buffering`) from `playlistStatusUpdate`. Pure decisions (backoff, retry, position clamping, resume intent) live in `streamRecoveryLogic.ts` with no React Native imports so every branch is unit-testable; tests are in `src/store/__tests__/streamRecoveryLogic.test.ts`. Jam rooms re-fetch authoritative state on connectivity return via `useJam.getState().resyncRoom()`, which reuses the existing `openSocket` reconnect path.

### Library, Playlists, Cloud Sync, Downloads & Imports (`src/store/library.ts`, `src/store/librarySync.ts`, `src/store/downloads.ts`, `src/store/spotifyImport.ts`, `src/store/csvImport.ts`)
- **Liked Songs:** `LIKED_PLAYLIST_ID` (`pl_liked_songs`) automatically syncs with liked tracks.
- **Cloud Sync (`src/store/librarySync.ts`, `supabase/migrations/20261219_user_library.sql`):** Syncs `likes`, `recent`, and `playlists` per authenticated user to Supabase `user_library` with local-remote merge and 2.5s debounced upserts.
- **Offline Downloads (`src/store/downloads.ts`):** Persists downloaded tracks (`pb-downloads-v1`) for single songs (via `OptionsSheet`) and playlists, shown in Library's **Downloaded Songs** section and resolved offline-first in `src/store/player.ts`.
- **Spotify & Exportify CSV Import:**
  - `src/api/spotify.ts`, `src/api/csv.ts`, `src/api/spotifyMatcher.ts`, `src/api/resumableMatcher.ts`, `src/api/libraryDedupe.ts`.
  - Supports checkpointed/resumable matching and deduplication (`matched`, `needsReview`, `notFound`, `alreadyInLibrary`).

### Lyrics (`src/api/lyrics.ts`, `src/api/lrc.ts`, `src/store/lyricsCache.ts`, `src/store/livePosition.ts`, `src/store/livePositionLogic.ts`)
- Fetches synced LRC and plain lyrics from LRCLIB (`fetchLyricsFromLrclib`).
- `src/api/lrc.ts`: `parseLyrics` accepts LRC text (dot or legacy colon centiseconds, multi-timestamp lines, global `[offset:]`, enhanced `<mm:ss.xx>` word tags stripped) or JSON timed lyrics (`[{time,text}]`, `[{startTimeMs,words}]`, `{lines|lyrics|synced}`, timestamp strings); `activeLineIndex` resolves the exact line by binary search with no default backward lag (`prevIndex`/`buffering`/`toleranceSec` are opt-in), and `seekTimeForLine` aligns tap-to-seek with the per-song offset.
- `src/store/livePosition.ts` + `livePositionLogic.ts`: a shared live playback clock anchored to every real player update and extrapolated between coarse 500ms/native status ticks while playing (`useLivePosition`, `useActiveLineIndex`, monotonic `seekEpoch` bumped on every seek/track restart). `GlassPlayer` and `app/lyrics.tsx` evaluate lyric lines against this clock, so lines switch exactly on their timestamps and snap immediately on scrubs; unit tests live in `src/store/__tests__/livePositionLogic.test.ts`.

### Jam Together (`src/api/jamClient.ts`, `src/store/jam.ts`, `app/jam.tsx`, `supabase/functions/jam/index.ts`)
- Real-time shared listening room via Supabase Edge Function WebSocket (`wss://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/jam`), authenticated via Supabase session JWT (`withJamAuthToken`), with persistent `useJam` session state and Spotify-style drift/playback sync.

### Auth & App Updates (`src/api/supabase.ts`, `src/api/appUpdate.ts`, `src/store/appUpdate.ts`, `src/components/AppUpdateModal.tsx`)
- Google OAuth via Supabase (`src/api/supabase.ts`, `app/login.tsx`, `app/auth/callback.tsx`).
- Startup/Settings update check against GitHub Releases (`src/api/appUpdate.ts`).

### UI, Player & Theme (`src/components/`, `src/theme/`)
- `src/components/player/GlassPlayer.tsx` + `Artwork.tsx`, `Controls.tsx`, `ProgressBar.tsx`, `QueueView.tsx`, `TrackInfo.tsx`, `UtilityBar.tsx`, `PlayerMenuSheet.tsx`, `QueueSheet.tsx`, `SleepTimerSheet.tsx`, `Background.tsx`. The player screen has no volume slider; level is still stored in `usePlayer.volume` and adjusted from the audio-output sheet.
- `MiniPlayer.tsx`, `NavDock.tsx`, `SongListRow.tsx`, `OptionsSheet.tsx`, `AudioOutputSheet.tsx`, `ToastHost.tsx`, `ErrorBoundary.tsx`.
- `src/theme/useSkin.ts`, `tokens.ts`, `glass.ts`, `layout.ts`, `fonts.ts`, `motionConfig.ts` — supports glass/light/dark/default themes and desktop/mobile responsive layout.

---

## 4. Commands & Verification

Run all commands from `punjabi-beats-react/`:

```bash
npm test                                    # Node test runner (216 unit tests across src/*/__tests__)
npx tsc --noEmit                            # TypeScript check (note: supabase/functions Edge functions use Deno globals; ignore those supabase-only errors)
npx expo start                              # Start Expo dev server
npm run desktop                             # Run Electron desktop app
npm run export                              # Export web build to dist/
npm run test:e2e                            # Playwright E2E tests
```

---

## 5. Rules for AI Agents

1. **Stay in TypeScript (`app/` and `src/`):** Never write Java/Kotlin or switch the project to native Android code unless explicitly requested.
2. **Expo SDK Compatibility:** Check `package.json` (`expo ~58.1.2`) and use `npx expo install <pkg>` when adding Expo/RN dependencies.
3. **Never Commit Secrets:** Never print or commit API keys, keystores, passwords, or OAuth client secrets.
4. **Verify Before Finishing:** Always run `npm test` and `npx tsc --noEmit` (checking for 0 errors in `app/` and `src/`) after code changes.
5. **Keep `AGENTS.md` Updated:** Always update this `AGENTS.md` file after completing work if any screens, stores, APIs, architecture, or build/test commands changed.
