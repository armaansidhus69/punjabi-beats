import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useUi } from '../store/ui';
import { resolveEffectiveReducedMotion } from '../store/uiLogic';

/** Tracks OS / browser reduced-motion preference combined with the in-app Reduce animation toggle. */
export function useReducedMotion(): boolean {
  const [osReduced, setOsReduced] = useState(false);
  const userReduced = useUi((s) => s.reduceMotion);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setOsReduced(Boolean(v));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => {
      setOsReduced(Boolean(v));
    });

    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  return resolveEffectiveReducedMotion(osReduced, userReduced);
}
