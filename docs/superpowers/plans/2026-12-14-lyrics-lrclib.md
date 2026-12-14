# Lyrics & LRCLIB Matching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve LRCLIB lyrics matching (title, artist, duration, cleaned-title fallback), fix LRC centisecond parsing, cache found lyrics, and refine active-line highlight, accurate auto-scroll, tap-to-seek, and "No lyrics found" state.

**Architecture:** Fix LRC timestamp parsing in `src/api/lrc.ts`. Extract LRCLIB fetching, title cleaning, candidate scoring (title + artist + duration), and persistent caching into pure TypeScript `src/api/lyrics.ts` (delegated from `src/api/saavn.ts`). Update `app/lyrics.tsx` to measure line positions for accurate auto-scroll, highlight active lines, seek on tap, and display a clear `"No lyrics found"` state.

**Tech Stack:** TypeScript, LRCLIB REST API (`/api/get`, `/api/search`), `AsyncStorage` cache, React Native `ScrollView`, Node.js `node --test`.

## Global Constraints

- Use LRCLIB only (do not add other providers yet).
- Match by title, artist, and duration; try cleaned title (without `"From ..."`, `"feat."`, etc.) if exact lookup misses.
- Highlight current line, auto-scroll, and tap a line to seek.
- Cache found lyrics and show a clear `"No lyrics found"` message when unavailable.
- Test 20 real Punjabi songs and report counts (synced / plain / none); commit after testing.

---

### Task 1: Fix LRC Timestamp Parsing (`src/api/lrc.ts`)

**Files:**
- Create: `src/api/__tests__/lrc.test.ts`
- Modify: `src/api/lrc.ts`

- [ ] **Step 1: Write failing tests for 2-digit centiseconds (`[01:23.45]` → `83.45s`), 3-digit milliseconds (`[01:23.450]` → `83.45s`), multi-timestamp lines, and `activeLineIndex`**
- [ ] **Step 2: Run `npm test` and confirm FAIL**
- [ ] **Step 3: Fix `parseLrc` in `src/api/lrc.ts`**
- [ ] **Step 4: Run `npm test` and confirm PASS**

---

### Task 2: LRCLIB Matching + Cleaning + Persistent Cache (`src/api/lyrics.ts`)

**Files:**
- Create: `src/api/__tests__/lyrics.test.ts`
- Create: `src/api/lyrics.ts`
- Modify: `src/api/saavn.ts` (delegate `fetchLyrics` to `src/api/lyrics.ts`)

- [ ] **Step 1: Write failing tests for `cleanTrackTitle` (removing `From ...`, `feat.`, `ft.`, `[Official Video]`, etc.), `/api/get` with `duration`, cleaned-title + `/api/search` duration-scored fallback, caching found lyrics (and not caching misses), and `not_found` result**
- [ ] **Step 2: Run `npm test` and confirm FAIL**
- [ ] **Step 3: Implement `src/api/lyrics.ts` and wire into `src/api/saavn.ts`**
- [ ] **Step 4: Run `npm test` and confirm PASS**

---

### Task 3: Lyrics Screen Highlight, Measured Auto-Scroll, Tap-to-Seek & No Lyrics UI (`app/lyrics.tsx`)

**Files:**
- Modify: `app/lyrics.tsx`

- [ ] **Step 1: Use `activeLineIndex` from `src/api/lrc`, measure line `y` offsets with `onLayout` for centered auto-scroll, highlight active line with a frosted active container, keep tap-to-seek on every synced line, and display `"No lyrics found"` when missing**
- [ ] **Step 2: Run `npm test`, `npx tsc --noEmit`, `npm run export`**
- [ ] **Step 3: Run live test across 20 real Punjabi songs against LRCLIB and record exact synced / plain / missing counts**
- [ ] **Step 4: Relaunch Electron, verify visually, and commit**
