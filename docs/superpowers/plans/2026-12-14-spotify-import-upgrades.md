# Spotify Import Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull `spotify-import`'s album link support, >100-track Spotify GraphQL paging via the embed anonymous token, and BitChord-style title/version/artist/duration/album scoring into `punjabi-beats-react` while preserving JioSaavn playback, `Needs review` safety, and CSV compatibility.

**Architecture:** Extend `src/api/spotify.ts` (`parseSpotifyResource`, `fetchRemainingSpotifyTracks`, `parseSpotifyEmbedHtml` token/total extraction) and `electron/main.js` (`/api/spotify-playlist` supporting `kind=playlist|album` + server-side Pathfinder paging). Upgrade `src/api/spotifyMatcher.ts` with title packaging stripping, bidirectional version-marker checks, short-title containment guard, 30s runtime veto, and album bonus while keeping `matched` / `needs_review` / `not_found` buckets.

**Tech Stack:** TypeScript, Spotify embed `__NEXT_DATA__` + Pathfinder GraphQL, Electron HTTP proxy, Node.js `node --test`.

## Global Constraints

- Keep JioSaavn/Audius playback (`Song` type unchanged) and `Needs review` bucket (never auto-add unsure matches).
- Keep all existing CSV and Spotify unit tests passing.
- Test and commit.

---

### Task 1: Album Links & >100-Track Spotify Paging (`src/api/spotify.ts` & `electron/main.js`)

**Files:**
- Modify: `src/api/__tests__/spotify.test.ts`
- Modify: `src/api/spotify.ts`
- Modify: `electron/main.js`

- [ ] **Step 1: Add failing tests in `src/api/__tests__/spotify.test.ts` for album URL/URI parsing (`parseSpotifyResource`), extracting `pageToken`/`totalTracks`, paging past 100 tracks via Pathfinder GraphQL, and fallback `maybeTruncated = true` when Pathfinder refuses**
- [ ] **Step 2: Run `npm test` to confirm RED**
- [ ] **Step 3: Implement album support and GraphQL paging in `src/api/spotify.ts` and `electron/main.js`**
- [ ] **Step 4: Run `npm test` to confirm GREEN**

---

### Task 2: Stricter Version-Marker, Runtime-Veto & Album Scoring (`src/api/spotifyMatcher.ts`)

**Files:**
- Modify: `src/api/__tests__/spotifyMatcher.test.ts`
- Modify: `src/api/spotifyMatcher.ts`
- Modify: `src/components/SpotifyImportModal.tsx` (update placeholder/copy for playlist or album links + preserve playlist order with `buildOrderedPlaylistSongs`)

- [ ] **Step 1: Add failing tests for short-title guard (`"295"` vs `"2959"`), >30s runtime mismatch → `needs_review`, version marker agreement (`"Lover (Acoustic)"` vs `"Lover"` → `needs_review`), and album bonus picking the exact album release**
- [ ] **Step 2: Run `npm test` to confirm RED**
- [ ] **Step 3: Upgrade `src/api/spotifyMatcher.ts` and `src/components/SpotifyImportModal.tsx`**
- [ ] **Step 4: Run `npm test`, `npx tsc --noEmit`, `npm run export`, test a real >100-track public Spotify playlist + album link, relaunch Electron, and commit**
