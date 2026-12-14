# Spotify Playlist Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import a public Spotify playlist by URL without Spotify login or API keys, match tracks by title and artist into Matched / Needs review / Not found buckets, and save the matched tracks as a new playable playlist in Library.

**Architecture:** Pure TypeScript modules (`src/api/spotify.ts`, `src/api/spotifyMatcher.ts`) handle URL parsing, embed `__NEXT_DATA__` HTML parsing, platform gating (Electron proxy `/api/spotify-playlist` on desktop, direct fetch on native, explicit unsupported message on plain web), and two-factor (title + artist) matching against `searchSongs`. `electron/main.js` proxies the embed fetch to avoid browser CORS, and `src/components/SpotifyImportModal.tsx` + `app/library.tsx` present the import flow and expandable/playable saved playlists.

**Tech Stack:** TypeScript, React Native / Expo Router, Electron loopback HTTP server, Node.js `node --test` (Node 24 native TS).

## Global Constraints

- No Spotify login and no Spotify API keys.
- Match on both title and artist; unsure matches go to `"Needs review"` instead of adding a wrong song.
- Clear error messages for private/not-found links, invalid links, or changed Spotify page format.
- Warn the user if a playlist has ~100 tracks and may be cut off by Spotify's embed limit.
- On plain web (non-Electron browser), state that import works only in the phone or desktop app.
- Add automated tests using a saved sample response, verify against one real public Spotify playlist, and commit.

## Review Focus

- Spotify embed returns HTTP `200` with `props.pageProps.status === 404` inside `__NEXT_DATA__` for private/nonexistent playlists — must map to private/not-found error, not format-changed.
- Spotify artist strings in `subtitle` contain non-breaking spaces (`\u00a0`) after commas — must normalize whitespace before search and matching.
- Featured artists (`(feat. X)`), remasters (`- Remastered 2020`), and movie tags (`(From "...")`) must not cause false mismatches or false `"Needs review"` noise, while different-artist covers/remixes must land in `"Needs review"` rather than `"Matched"`.
- Playlists with `>= 100` tracks must surface the ~100-song truncation warning.
- Plain web browsers without Electron must fail fast with the phone/desktop-only message before attempting a CORS-blocked `fetch`.

---

### Task 1: Spotify URL & Embed HTML Parser + Platform Fetch (`src/api/spotify.ts`)

**Files:**
- Create: `src/api/__tests__/fixtures/spotify-embed-sample.html`
- Create: `src/api/__tests__/spotify.test.ts`
- Create: `src/api/spotify.ts`
- Modify: `package.json` (add `"test": "node --test src/api/__tests__/*.test.ts"`)

**Interfaces:**
- Produces: `SpotifyTrack`, `SpotifyPlaylistResult`, `SpotifyImportError`, `parseSpotifyPlaylistId`, `parseSpotifyEmbedHtml`, `fetchSpotifyPlaylist`

- [ ] **Step 1: Save sample Spotify embed HTML fixture and write failing parser/platform tests**
- [ ] **Step 2: Run `npm test` and confirm FAIL (`Cannot find module '../spotify.ts'`)**
- [ ] **Step 3: Implement `src/api/spotify.ts` (`parseSpotifyPlaylistId`, `parseSpotifyEmbedHtml`, `fetchSpotifyPlaylist`)**
- [ ] **Step 4: Run `npm test` and confirm PASS**
- [ ] **Step 5: Commit**

---

### Task 2: Title + Artist Track Matcher (`src/api/spotifyMatcher.ts`)

**Files:**
- Create: `src/api/__tests__/spotifyMatcher.test.ts`
- Create: `src/api/spotifyMatcher.ts`

**Interfaces:**
- Consumes: `SpotifyTrack` from `src/api/spotify.ts`, `Song` from `src/api/saavn.ts`
- Produces: `MatchStatus` (`'matched' | 'needs_review' | 'not_found'`), `TrackMatchResult`, `PlaylistMatchSummary`, `matchSpotifyTrack`, `matchSpotifyPlaylist`

- [ ] **Step 1: Write failing tests covering exact title+artist match, uncertain artist/remix → `needs_review`, zero/unrelated hits → `not_found`, and `matchSpotifyPlaylist` progress & counts**
- [ ] **Step 2: Run `npm test` and confirm FAIL**
- [ ] **Step 3: Implement `src/api/spotifyMatcher.ts`**
- [ ] **Step 4: Run `npm test` and confirm PASS**
- [ ] **Step 5: Commit**

---

### Task 3: Electron Loopback Proxy + Library UI & Import Modal

**Files:**
- Modify: `electron/main.js` (add `/api/spotify-playlist` route)
- Create: `src/components/SpotifyImportModal.tsx`
- Modify: `app/library.tsx` (Import Spotify button + expandable playable saved playlists)

**Interfaces:**
- Consumes: `fetchSpotifyPlaylist`, `matchSpotifyPlaylist`, `useLibrary.createPlaylist`

- [ ] **Step 1: Add `/api/spotify-playlist` handler in `electron/main.js`**
- [ ] **Step 2: Build `src/components/SpotifyImportModal.tsx` (plain-web notice, link input, progress, 100-song truncation warning, Matched / Needs review / Not found sections, candidate selection for review items, save as new playlist)**
- [ ] **Step 3: Update `app/library.tsx` with Import button and expandable/playable saved playlists**
- [ ] **Step 4: Run `npm test`, `npx tsc --noEmit`, and `npm run export`**
- [ ] **Step 5: Verify against a real public Spotify playlist end-to-end, relaunch Electron, and commit**
