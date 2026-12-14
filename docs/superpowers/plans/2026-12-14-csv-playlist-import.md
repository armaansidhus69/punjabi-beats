# Exportify CSV Playlist Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add resumable, rate-limit-safe Exportify CSV playlist import (supporting 1600+ songs) across phone, desktop, and web next to the Spotify link import, reusing the existing title+artist matcher and preserving playlist order.

**Architecture:** Pure TypeScript CSV parser (`src/api/csv.ts`) parses RFC-4180 Exportify CSV (`Track Name`, `Artist Name(s)`, optional `Duration (ms)`) into indexed tracks without skipping rows silently. A resilient batch runner + persisted Zustand/AsyncStorage store (`src/store/csvImport.ts`) processes small batches (`5` tracks) with exponential backoff retries on rate limits/transient errors, pause/resume checkpoints, and zero silent skips. `src/components/CsvImportModal.tsx` renders a virtualized `FlatList` across Matched / Needs review / Not found tabs for smooth 1600-row scrolling and saves selected tracks in original playlist order via `useLibrary.createPlaylist`.

**Tech Stack:** TypeScript, React Native `FlatList`, `expo-document-picker`, Zustand + `AsyncStorage`, Node.js `node --test`.

## Global Constraints

- Read Exportify CSV `Track Name` and `Artist Name(s)` (plus optional `Duration (ms)`).
- Reuse `matchSpotifyTrack` from `src/api/spotifyMatcher.ts`.
- Process in small batches with live progress, pause, and resume; retry on rate limits; keep progress across app closes.
- Keep `Matched`, `Needs review`, and `Not found` lists; save in original playlist order; never skip songs silently.
- Works on phone app (Android/iOS), desktop (Electron), and web browsers.
- Smooth scrolling for a 1600-song list (`FlatList` virtualization).
- Test with a 1600-row sample and commit.

## Review Focus

- RFC-4180 CSV quirks: UTF-8 BOM (`\uFEFF`), quoted fields containing commas (`"Artist 1, Artist 2"`), escaped double quotes (`""`), CRLF (`\r\n`), and trailing empty lines vs malformed rows with missing track names.
- Rate limits (`HTTP 429` / `5xx` / network failure) must retry with backoff and, if still failing, pause at the exact track index rather than silently falling into `not_found`.
- Saving a playlist after picking candidates from `Needs review` must emit songs in original `0..N-1` CSV row order, not grouped by status.
- Persisting a 1600-row session must checkpoint per batch (not per row) so `AsyncStorage` serialization doesn't bottleneck the batch loop.
- Web & Electron file picking must read the selected `File` without native-only modules, and phone must read local URIs cleanly via `expo-document-picker`.

---

### Task 1: Exportify CSV Parser (`src/api/csv.ts`)

**Files:**
- Create: `src/api/__tests__/csv.test.ts`
- Create: `src/api/csv.ts`

**Interfaces:**
- Consumes: `SpotifyTrack` from `src/api/spotify.ts`
- Produces: `CsvParseError`, `CsvTrackRow` (`{ index: number; track: SpotifyTrack; issue?: string }`), `parseExportifyCsv(text: string): CsvTrackRow[]`

- [ ] **Step 1: Write failing tests covering Exportify headers, quoted commas/escaped quotes, BOM + CRLF, missing required headers, empty track names (not silently skipped), and a 1600-row CSV parse**
- [ ] **Step 2: Run `npm test` and confirm FAIL**
- [ ] **Step 3: Implement `src/api/csv.ts`**
- [ ] **Step 4: Run `npm test` and confirm PASS**

---

### Task 2: Rate-Limit Retry & Resumable Batch Runner (`src/api/resumableMatcher.ts`) + Persisted Store (`src/store/csvImport.ts`)

**Files:**
- Modify: `src/api/spotifyMatcher.ts` (propagate transient/rate-limit errors via `throwOnTransient` option or helper so they are retried/paused rather than turned into `not_found`)
- Create: `src/api/__tests__/resumableMatcher.test.ts`
- Create: `src/api/resumableMatcher.ts`
- Create: `src/store/csvImport.ts`

**Interfaces:**
- Consumes: `matchSpotifyTrack`, `TrackMatchResult` from `src/api/spotifyMatcher.ts`; `CsvTrackRow` from `src/api/csv.ts`
- Produces: `searchWithRetry`, `runResumableBatches`, `buildOrderedPlaylistSongs`, `useCsvImport`

- [ ] **Step 1: Write failing tests covering 1600-row sample batch processing, rate-limit retries (`HTTP 429`) succeeding, exhausted rate-limit pausing at exact index without silent skipping, pause/resume continuation, and playlist-order saving (`buildOrderedPlaylistSongs`)**
- [ ] **Step 2: Run `npm test` and confirm FAIL**
- [ ] **Step 3: Implement `searchWithRetry`, `runResumableBatches`, `buildOrderedPlaylistSongs` in `src/api/resumableMatcher.ts` and persisted `useCsvImport` in `src/store/csvImport.ts`**
- [ ] **Step 4: Run `npm test` and confirm PASS**

---

### Task 3: Cross-Platform File Picker + Virtualized `CsvImportModal` + Library Integration

**Files:**
- Modify: `package.json` (via `npx expo install expo-document-picker`)
- Create: `src/components/CsvImportModal.tsx`
- Modify: `app/library.tsx` (add `+ CSV` button next to `+ Spotify`, plus Resume CSV banner when an unfinished session exists)

**Interfaces:**
- Consumes: `parseExportifyCsv`, `useCsvImport`, `buildOrderedPlaylistSongs`, `useLibrary.createPlaylist`

- [ ] **Step 1: Install `expo-document-picker` using `npx expo install expo-document-picker`**
- [ ] **Step 2: Build `src/components/CsvImportModal.tsx` with `.csv` file picker + paste fallback, small-batch progress bar, Pause/Resume/Cancel controls, Matched / Needs review / Not found filter tabs over a virtualized `FlatList`, and Save Playlist in original order**
- [ ] **Step 3: Wire `+ CSV` button and Resume banner into `app/library.tsx`**
- [ ] **Step 4: Run `npm test`, `npx tsc --noEmit`, `npm run export`, verify 1600-row UI scrolling & behavior in headless Playwright, relaunch Electron, and commit**
