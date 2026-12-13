# Punjabi Beats React Mini Player, Settings, and Browser E2E

**Status:** Proposed; awaiting review

## Goal

Improve the React app's compact playback controls, expose only truthful and
working Settings, and add deterministic browser tests for the web app. Keep the
existing dark visual identity and verify phone-sized layouts.

The starting checkpoint is commit `fe8e690`.

## Current state

- `MiniPlayer` is positioned at a fixed `bottom: 100`, shows artwork, title,
  textual playback status/time, play/pause, and next. It omits the artist and a
  thin graphical progress line.
- `NavDock` is independently positioned at the bottom. The screen container
  remains full height behind both overlays; per-screen scroll padding is not a
  reliable guarantee that the last item is unobscured.
- The React Settings page contains system telemetry, library counts, and About,
  but no preference controls.
- React already has a persisted two-value `UiMode`, but `useSkin()` always
  returns Glass, so that selection is not reflected consistently. AutoDJ works
  from Radio, but its value is not persisted.
- The app routes are Home (`/`), Explore, Radio, Library, Search, Settings, and
  Lyrics. The player is a modal opened from the mini-player.
- There is no Playwright dependency, config, or E2E command.

## Settings comparison: missing Kotlin options

These controls are visible in Kotlin's `SettingsScreen` but are absent or
unsupported in React:

| Kotlin option | React status and handling |
|---|---|
| Seven theme presets; System, Dark, and Light modes | Not implemented. React has only BitChord/Glass player styles; make those two styles work, but do not claim parity with the seven themes or OS modes. |
| Six player deck styles | Not implemented. Expose only the two existing player styles. |
| Tempo and pitch | Not implemented; omit. |
| Skip silence and crossfade | Not implemented; omit. |
| 10-band equalizer, bass boost, virtualizer | No matching React DSP implementation; omit. |
| Equalizer screen, car dashboard, car DSP calibration | Android/native-specific or absent in React; omit. |
| Dolby Atmos and car-mode auto-launch over Bluetooth | Platform-specific and absent in React; omit. |
| Lyrics alignment, text size, line spacing, live preview | Not implemented; omit. |
| Slider haptics and heartbeat vibration | Not implemented; omit. |
| Streaming-quality row | Kotlin displays a value but has no selection control in this screen; do not add a non-functional React control. |
| Dynamic Island | The Kotlin view model exposes state, but the Settings screen renders no visible control; not treated as a missing visible option. |

React's existing volume control remains in the player; it will not be duplicated
as a Settings feature. Keep the current library stats and About content.

## Proposed design

### Mini-player and screen layout

- Keep the tab dock floating above the bottom safe area.
- When a track is loaded, show a compact bar immediately above the dock with
  cover art, one-line title and artist, and a play/pause control.
- Render a thin progress track along the bottom edge of the bar, using current
  position and duration; show zero progress safely when duration is unknown.
- The bar's non-control area opens the full player. The play/pause control must
  not also trigger the open action. Remove the mini-player's next button to
  preserve the requested compact Spotify-style hierarchy.
- Reserve layout space for the actual bottom-control stack. When there is no
  track, reserve the dock space only; when loaded, reserve both dock and
  mini-player space. This makes the screen viewport end above the controls so
  scrolling can reveal the last item instead of leaving it behind an overlay.
- Use safe-area and width scaling already present in the app. Check both
  360×640 and 390×844, including Lyrics and short scrollable lists.

### Settings

Retain the screenshot's dark background, rounded panels, and existing accent
colors, while grouping controls in the Kotlin screen's section-card style.

Add only:

1. **Player style:** BitChord and Glass, backed by the existing persisted
   `UiMode`. Make `useSkin()` honor the selected mode so the setting has a
   visible effect on the mini/full player.
2. **AutoDJ:** on/off, backed by the existing player action and persisted with
   the other player preferences.

Keep the current library counts/current track and About sections. Do not render
disabled placeholders for unsupported Kotlin controls. Report those controls
and platform limitations after implementation.

### Browser E2E

- Add `@playwright/test`, a Playwright config, and the single command
  `npm run test:e2e`. The command starts the Expo web server itself on a
  dedicated port and waits for readiness.
- Use deterministic fixtures for catalog/search, lyrics, artwork, and audio so
  tests do not depend on third-party uptime or produce false console errors.
- At both requested viewports, verify all seven routes open, capture each
  screen, exercise a meaningful control/navigation action, and fail on browser
  page errors or console errors.
- Verify selecting a song shows the mini-player; its controls respond, its
  body opens the full player, and the final content remains reachable above the
  mini-player and dock.
- Verify Settings selections persist after reload.
- Save viewport screenshots under `e2e/screenshots`, including the full-player
  overlay at both viewport sizes.

## Acceptance criteria

1. A loaded track shows artwork, title, artist, play/pause, and a thin progress
   line above the dock at 360×640 and 390×844.
2. The mini-player body opens the full player; play/pause does not open it.
3. The last scrollable item can be brought fully into view without being covered
   by either bottom control.
4. Settings exposes only the two working player-style choices and AutoDJ; both
   survive reload. Existing stats and About remain.
5. `npm run test:e2e` launches the web app and passes the route, interaction,
   persistence, viewport, and console checks. It saves screenshots for every
   route and the player overlay at each viewport.
6. TypeScript validation and the web export still pass.

## Risks and boundaries

- Web audio behavior can vary between browsers. Tests will use a valid
  deterministic audio fixture and assert app-level playback state/controls,
  while documenting that this does not verify production CDN playback.
- Settings intentionally do not claim native DSP, Bluetooth, car-mode, or
  Android-only capabilities in the cross-platform React app.
- The Kotlin project remains unchanged.
- No other unspecified app bugs are in scope.
