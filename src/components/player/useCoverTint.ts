import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Dominant colour of the cover, darkened, as an rgb() string. Null when it can't
 * be read (native platforms, CORS, or no colourful pixels) — callers use their fallback.
 * Samples a 32×32 downscale on web; buckets pixels in 4-bit RGB and averages the
 * most common bucket, skipping near-black, near-white and grey pixels.
 */
export function useCoverTint(uri?: string): string | null {
  const [tint, setTint] = useState<string | null>(null);

  useEffect(() => {
    setTint(null);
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
        const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          if (max < 40 || min > 215 || max - min < 25) continue; // too dark, too light, or grey
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
          const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
          e.n++; e.r += r; e.g += g; e.b += b;
          buckets.set(key, e);
        }
        let best: { n: number; r: number; g: number; b: number } | null = null;
        for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
        if (!best) return setTint(null);
        const k = 0.6; // darken
        setTint(`rgb(${Math.round((best.r / best.n) * k)},${Math.round((best.g / best.n) * k)},${Math.round((best.b / best.n) * k)})`);
      } catch {
        setTint(null);
      }
    };
    img.onerror = () => {
      if (!cancelled) setTint(null);
    };
    img.src = uri;
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return tint;
}
