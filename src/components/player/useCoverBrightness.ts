import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Mean luminance (0–1) above which a cover counts as bright. */
const BRIGHT_THRESHOLD = 0.6;

/**
 * True when the cover artwork is bright. Samples a 32×32 downscale on web via
 * canvas. Native platforms cannot read pixels here, so they stay "dark"
 * (the original styling). Also false when the image can't be read (e.g. CORS).
 */
export function useCoverBrightness(uri?: string): boolean {
  const [bright, setBright] = useState(false);

  useEffect(() => {
    setBright(false);
    if (Platform.OS !== 'web' || !uri || typeof window === 'undefined') return;
    let cancelled = false;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 32, 32);
        const { data } = ctx.getImageData(0, 0, 32, 32);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        }
        setBright(sum / (data.length / 4) > BRIGHT_THRESHOLD);
      } catch {
        setBright(false);
      }
    };
    img.onerror = () => {
      if (!cancelled) setBright(false);
    };
    img.src = uri;
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return bright;
}
