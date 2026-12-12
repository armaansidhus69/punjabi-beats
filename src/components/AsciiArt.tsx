import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/tokens';

/**
 * ASCII album-art mode — samples the artwork on a hidden canvas and renders
 * it as a greyscale character grid. Web/desktop only (canvas); native builds
 * render nothing and the caller falls back to the normal artwork.
 */
const CHARS = ' .:-=+*#%@';

export function AsciiArt({ uri, size = 160 }: { uri: string; size?: number }) {
  const [lines, setLines] = useState<string[]>([]);
  const working = useRef(false);

  useEffect(() => {
    setLines([]);
    if (Platform.OS !== 'web' || !uri) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    working.current = true;
    img.onload = () => {
      const cols = 48;
      const aspect = (img.height || 1) / (img.width || 1);
      const rows = Math.max(1, Math.round(cols * aspect * 0.5)); // chars ~2:1
      const cv = document.createElement('canvas');
      cv.width = cols; cv.height = rows;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img as unknown as CanvasImageSource, 0, 0, cols, rows);
      const data = ctx.getImageData(0, 0, cols, rows).data;
      const out: string[] = [];
      for (let y = 0; y < rows; y++) {
        let row = '';
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          row += CHARS[Math.min(CHARS.length - 1, Math.floor((lum / 255) * CHARS.length))];
        }
        out.push(row);
      }
      setLines(out);
      working.current = false;
    };
    img.onerror = () => { working.current = false; };
    img.src = uri;
    return () => { working.current = false; };
  }, [uri]);

  if (Platform.OS !== 'web' || lines.length === 0) return null;

  return (
    <View style={[s.box, { width: size * 1.6, height: size * 1.05 }]}>
      <View style={s.grid} pointerEvents="none">
        {lines.map((l, i) => (
          <Text key={i} style={s.line} numberOfLines={1}>{l}</Text>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    backgroundColor: '#000',
    borderWidth: 1,
    borderColor: C.greenDim,
    borderRadius: 6,
    overflow: 'hidden',
  },
  grid: { flex: 1, justifyContent: 'center' },
  line: {
    fontFamily: F.mono,
    fontSize: 4.2,
    lineHeight: 4.2,
    color: C.green,
    textAlign: 'center',
    letterSpacing: 0,
  },
});
