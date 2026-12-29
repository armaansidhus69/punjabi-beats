import { useCallback, useEffect, useRef } from 'react';

/**
 * A tap within this window of the previous one counts as a double tap.
 * Kept under the ~300ms system double-tap range so the second tap feels instant.
 */
export const DOUBLE_TAP_WINDOW_MS = 280;

/**
 * How long a first tap waits before firing the single-tap action, in case a
 * second tap follows. Must exceed DOUBLE_TAP_WINDOW_MS, so a tap that lands
 * just outside the window can never be mistaken for an already-matured single
 * tap and fire twice for one gesture.
 */
export const DOUBLE_TAP_SINGLE_DELAY_MS = 400;

/**
 * Pure timing decision for a tap, given when it landed relative to the previous
 * tap and whether a single-tap action is already queued. Split out so the
 * single/double rule is unit-testable without React.
 *
 * - `'double'` — this tap is the second of a pair; act immediately.
 * - `'single-pending'` — first of a possible pair; hold the single-tap action.
 * - `'single'` — the queued single tap has matured with no second tap; fire it.
 */
export function resolveTapAction(
  now: number,
  lastTapAt: number,
  pendingSince: number | null,
): 'double' | 'single-pending' | 'single' {
  if (lastTapAt !== 0 && now - lastTapAt <= DOUBLE_TAP_WINDOW_MS) return 'double';
  if (pendingSince === null) return 'single-pending';
  return now - pendingSince >= DOUBLE_TAP_SINGLE_DELAY_MS ? 'single' : 'single-pending';
}

export interface DoubleTapHandlers<T> {
  /** Single tap — fires DOUBLE_TAP_SINGLE_DELAY_MS after the tap, if no second tap follows. */
  onSingleTap: (value: T) => void;
  /** Second tap within DOUBLE_TAP_WINDOW_MS — fires immediately. */
  onDoubleTap: (value: T) => void;
  /** Value handed to both handlers (e.g. the current song). */
  getValue: () => T;
}

/**
 * Disambiguates single vs double taps for one control.
 *
 * A double tap needs no delay — it acts on the second tap. A single tap waits
 * out DOUBLE_TAP_SINGLE_DELAY_MS, since we cannot know yet whether a second tap
 * is coming, so it lags slightly behind the press.
 *
 * Returns a `Pressable` handler plus a `cancelPending` to clear a queued single
 * tap when the control unmounts or the value it captured goes stale.
 */
export function useDoubleTapGesture<T>({ onSingleTap, onDoubleTap, getValue }: DoubleTapHandlers<T>) {
  // Handlers change identity every render; refs keep the press handler stable.
  const singleRef = useRef(onSingleTap);
  const doubleRef = useRef(onDoubleTap);
  const valueRef = useRef(getValue);
  singleRef.current = onSingleTap;
  doubleRef.current = onDoubleTap;
  valueRef.current = getValue;

  const lastTapAt = useRef(0);
  const pendingSince = useRef<number | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPending = useCallback(() => {
    if (pendingTimer.current !== null) {
      clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
    }
    pendingSince.current = null;
  }, []);

  const handlePress = () => {
    const now = Date.now();
    if (resolveTapAction(now, lastTapAt.current, pendingSince.current) === 'double') {
      // Second tap: act now and drop the single tap that was pending.
      cancelPending();
      lastTapAt.current = 0;
      doubleRef.current(valueRef.current());
      return;
    }
    lastTapAt.current = now;
    pendingSince.current = now;
    const value = valueRef.current();
    if (pendingTimer.current !== null) clearTimeout(pendingTimer.current);
    pendingTimer.current = setTimeout(() => {
      pendingTimer.current = null;
      pendingSince.current = null;
      lastTapAt.current = 0;
      singleRef.current(value);
    }, DOUBLE_TAP_SINGLE_DELAY_MS);
  };

  // Drop a queued single tap if the control goes away before it fires.
  useEffect(() => cancelPending, [cancelPending]);

  return { handlePress, cancelPending };
}