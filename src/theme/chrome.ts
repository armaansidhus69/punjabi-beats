/**
 * Floating bottom chrome geometry (design values for a 393px-wide phone; scale
 * with useScale()). Shared by NavDock, MiniPlayer, BackgroundImportBar, and the
 * scroll-clearance hook so they always line up and never overlap.
 */
export const CHROME = {
  /** Horizontal margin from the screen edge. */
  side: 14,
  /** Bottom nav bar. */
  navBottom: 14,
  navHeight: 66,
  navRadius: 32,
  /** Mini player sits stacked above the nav bar. */
  miniGap: 10,
  miniHeight: 64,
  miniRadius: 28,
  /** Background Spotify import progress bar sits above the mini player. */
  bgBarHeight: 48,
  bgBarGap: 8,
  /** Minimum scroll clearance below the floating chrome. */
  scrollClearance: 160,
} as const;
