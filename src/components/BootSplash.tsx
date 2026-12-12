import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { C, F } from '../theme/tokens';

const LINES = [
  'PUNJABI_BEATS_OS v2.0 — BITCHORD BIOS',
  '> mem_check 640K … OK',
  '> audio_daemon … ONLINE',
  '> saavn_link … CONNECTED',
  '> audius_fallback … ARMED',
  '> lrc_sync … ENABLED',
  '> matrix_palette … #00FF66',
  '> loading vibe.dll … DONE',
  'BOOT_COMPLETE.Press_anywhere',
];

/** CRT boot sequence — typed terminal lines, tap to skip. Shown once per session. */
export function BootSplash({ onDone }: { onDone: () => void }) {
  const [shown, setShown] = useState(0);
  const [flash, setFlash] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    if (shown >= LINES.length) {
      const f = setTimeout(() => setFlash(true), 350);
      const t = setTimeout(finish, 750);
      return () => { clearTimeout(f); clearTimeout(t); };
    }
    const t = setTimeout(() => setShown((s) => s + 1), shown === 0 ? 300 : 170 + Math.random() * 160);
    return () => clearTimeout(t);
  }, [shown]);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  return (
    <Pressable style={[s.root, flash && s.flash]} onPress={finish}>
      {LINES.slice(0, shown).map((l) => (
        <Text key={l} style={l.includes('BOOT_COMPLETE') ? s.final : s.line}>{l}</Text>
      ))}
      <View style={s.cursorRow}>
        <Text style={s.cursor}>█</Text>
      </View>
    </Pressable>
  );
}

const FILL: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };

const s = StyleSheet.create({
  root: {
    ...FILL,
    backgroundColor: '#000',
    padding: 24,
    paddingTop: 60,
    zIndex: 100,
  },
  flash: { backgroundColor: '#BFFFD6' },
  line: { fontFamily: F.mono, fontSize: 12, color: C.green, lineHeight: 22 },
  final: { fontFamily: F.mono, fontSize: 12, fontWeight: '700', color: C.amber, lineHeight: 22 },
  cursorRow: { marginTop: 8 },
  cursor: { fontFamily: F.mono, fontSize: 14, color: C.green },
});
