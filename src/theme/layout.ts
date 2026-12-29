import { useWindowDimensions } from 'react-native';
import { usePlayer } from '../store/player';
import { useSpotifyImport } from '../store/spotifyImport';
import { CHROME } from './chrome';

/** Sizes are designed for a 393px wide screen; scale with width, clamped for tablets/desktop. */
export function useScale(): number {
  const { width } = useWindowDimensions();
  return Math.min(1.2, Math.max(0.85, width / 393));
}

/** Bottom scroll clearance above NavDock (and MiniPlayer / BackgroundImportBar when visible). */
export function useBottomInsetPadding(): number {
  const k = useScale();
  const hasCurrent = usePlayer((s) => Boolean(s.current));
  const hasBgBar = useSpotifyImport(
    (st) => !st.modalOpen && (st.fetchingLink || (st.tracks.length > 0 && st.status !== 'idle' && !st.savedSummary)),
  );
  const base = hasCurrent
    ? CHROME.navBottom + CHROME.navHeight + CHROME.miniGap + CHROME.miniHeight + 6
    : CHROME.navBottom + CHROME.navHeight + 16;
  return (base + (hasBgBar ? 56 : 0)) * k;
}
