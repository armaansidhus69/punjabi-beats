# Punjabi Beats — BitChord (React)

Cross-platform port of the Punjabi Beats Android app: **Android, iOS, Windows, Linux (and macOS)** from one React codebase.

## All devices

| Platform | How |
|---|---|
| **Web (any OS)** | `npm run web` → http://localhost:8081 |
| **Windows** | `npm run desktop:pack` → `dist/win-unpacked/Punjabi Beats.exe`; installer via `npm run desktop:build` (NSIS + portable) |
| **Linux** | `npm run desktop:build` on a Linux machine (or CI) → AppImage |
| **macOS** | `npm run desktop:build` on macOS → .dmg |
| **Android TV / Fire TV** | Same APK as Android: `eas build -p android` (leanback launcher intent included) or sideload a local build; UI auto-scales to the 10-foot interface |
| **Android / iOS** | `npm start` → scan QR with **Expo Go**; store builds via `eas build -p android` / `-p ios` |

The desktop shell is Electron: it serves the exported Expo web bundle (`dist/`) on a loopback port inside a native window — no backend needed.

## Run it

```bash
cd punjabi-beats-react
npm install

# Browser / desktop dev
npm run web

# Android or iOS via Expo Go
npm start        # then scan the QR code with Expo Go

# Desktop (Windows/Linux/macOS)
npm run export           # build dist/
npx electron .           # run the shell
npm run desktop:pack     # export + unpacked desktop build
npm run desktop:build    # export + installers (NSIS/AppImage/dmg)
```

## Stack
- Expo (React Native + TypeScript) + Expo Router
- expo-audio playback, Zustand state, AsyncStorage persistence
- Web build (react-native-web) → wrap with Tauri for Windows/Linux desktop shells

## Sources (same chain as the Android app)
- JioSaavn catalogue/streams via saavn.dev-format mirrors (failover built in)
- Audius fallback streams, LRCLIB lyrics

## UI
BitChord Section 7 chiptune/terminal theme: matrix green on near-black, monospace telemetry, ASCII progress bars, floating nav dock, full player deck `[BITCHORD_DECK_v2]`.

## Implemented
Home feed, search, full player deck (BitChord terminal + Liquid Glass skins), mini player, queue auto-advance, likes/recents/playlists, synced lyrics (karaoke highlight + live lyric line in the deck), CRT boot splash, ASCII album-art mode, VU meter, Settings.

## Roadmap (not yet built)
Home feed redesign in glass mode (hero cards), Ctrl+K command palette, Auto-DJ queue, sleep timer, crossfade, equalizer.

## Notes
- On Windows CI/dev, unset `ELECTRON_RUN_AS_NODE` before running Electron if your host exports it.
- Linux/macOS installer builds must run on those platforms (GitHub Actions works well).

## TV
- `IS_TV` detection (`Platform.isTV` + TV user-agent sniffing) scales the whole UI 1.35× for the 10-foot view.
- Rows/dock get a green focus ring so D-pad navigation is visible.
- `app.json` registers a `LEANBACK_LAUNCHER` intent, so the built APK shows up on the Android TV / Fire TV home screen.
- Landscape orientation is forced for TV compatibility (phones also run landscape).
