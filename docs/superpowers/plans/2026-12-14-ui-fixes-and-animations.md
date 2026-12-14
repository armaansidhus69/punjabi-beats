# UI Fixes & Like/UI Animations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 5 audited UI issues (`OptionsSheet` stacking/offset, `PlayerDeck` white wide-screen backdrop, `TextInput` focus outline, `Radio` mood chip border notch, `GlassPlayer` caption clearance & bright cover contrast) and add short, smooth like and micro-animations that respect reduced motion without touching playback logic.

**Architecture:** Extract pure animation timing/config helpers (`src/theme/motion.ts`) tested with `node --test`, build `src/components/AnimatedHeart.tsx` using `Animated` + `AccessibilityInfo` reduced-motion listener, reuse `<AnimatedHeart>` across `MiniPlayer`, `SongListRow`, `TrackInfo`, and `Lyrics`, and apply the 5 targeted layout fixes.

**Tech Stack:** TypeScript, React Native `Animated` & `AccessibilityInfo`, `react-native-svg`, Node.js `node --test`.

## Global Constraints

- Do not modify `src/store/player.ts` or playback behavior.
- Keep animations short (`<= 220ms`) and smooth.
- Respect OS/browser `prefers-reduced-motion` (`AccessibilityInfo.isReduceMotionEnabled` / `reduceMotionChanged`).
- Test and commit.

---

### Task 1: Motion Config & Reduced Motion Helpers (`src/theme/motion.ts`)

**Files:**
- Create: `src/theme/__tests__/motion.test.ts`
- Create: `src/theme/motion.ts`

- [ ] **Step 1: Write failing tests for `getHeartAnimationConfig` and `getEntranceConfig` under normal vs reduced motion**
- [ ] **Step 2: Run tests to verify RED**
- [ ] **Step 3: Implement `src/theme/motion.ts` (`getHeartAnimationConfig`, `getEntranceConfig`, `useReducedMotion`)**
- [ ] **Step 4: Run tests to verify GREEN**

---

### Task 2: `AnimatedHeart` Component & Integration (`MiniPlayer`, `SongListRow`, `TrackInfo`, `Lyrics`)

**Files:**
- Create: `src/components/AnimatedHeart.tsx`
- Modify: `src/components/MiniPlayer.tsx`
- Modify: `src/components/SongListRow.tsx`
- Modify: `src/components/player/TrackInfo.tsx`
- Modify: `app/lyrics.tsx`

- [ ] **Step 1: Implement `src/components/AnimatedHeart.tsx` (fires pop + burst only on user toggle, never on initial mount or track change; instant when `reducedMotion` is true)**
- [ ] **Step 2: Replace static hearts in `MiniPlayer`, `SongListRow`, and `TrackInfo` with `AnimatedHeart`, and add `AnimatedHeart` + subtle MiniPlayer entrance**

---

### Task 3: Fix All 5 Audited UI Issues & Add Entrance Micro-Animations

**Files:**
- Modify: `src/components/OptionsSheet.tsx` (`zIndex: 50`, `top: 86 * k`, short fade+scale entrance)
- Modify: `src/components/PlayerDeck.tsx` (`backgroundColor: '#000000'` on `s.root`)
- Modify: `app/_layout.tsx` & `app/search.tsx` (remove ugly rectangular `input`/`textarea` browser focus outline)
- Modify: `app/radio.tsx` (replace `borderLeftWidth` notch on mood chips with clean colored dot)
- Modify: `src/components/player/GlassPlayer.tsx` (constrain `"Playing from ..."` between collapse chevron and right margin, strengthen bright-cover gradient scrims)

- [ ] **Step 1: Apply all 5 UI fixes + `OptionsSheet` entrance**
- [ ] **Step 2: Run `npm test`, `npx tsc --noEmit`, `npm run export`**
- [ ] **Step 3: Relaunch Electron, verify visually across `360×640`, `430×900`, `1024×768` (including `OptionsSheet`, `Radio`, `Search`, `AnimatedHeart` + `prefers-reduced-motion: reduce`), and commit**
