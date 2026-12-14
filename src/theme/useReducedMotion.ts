import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Tracks OS / browser reduced-motion preference (`prefers-reduced-motion`). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setReduced(Boolean(v));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => {
      setReduced(Boolean(v));
    });

    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}
