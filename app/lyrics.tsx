import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { C, F, fmtTime } from '../src/theme/tokens';
import { fetchLyrics } from '../src/api/saavn';
import { parseLrc, type Line } from '../src/api/lrc';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';

export default function Lyrics() {
  const current = usePlayer((s) => s.current);
  const position = usePlayer((s) => s.position);
  const toggle = usePlayer((s) => s.toggle);
  const playing = usePlayer((s) => s.playing);
  const [lines, setLines] = useState<Line[]>([]);
  const [plain, setPlain] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const textSize = useUi((s) => s.lyricsTextSize);
  const lineSpacing = useUi((s) => s.lyricsLineSpacing);

  useEffect(() => {
    if (!current) return;
    setLoading(true);
    setLines([]); setPlain(null);
    fetchLyrics(current)
      .then(({ synced, plain }) => {
        if (synced) setLines(parseLrc(synced));
        else setPlain(plain ?? 'NO_LYRICS_FOUND');
      })
      .catch(() => setPlain('LYRICS_FETCH_FAILED'))
      .finally(() => setLoading(false));
  }, [current?.id]);

  const activeIdx = useMemo(() => {
    let idx = -1;
    lines.forEach((l, i) => { if (position >= l.t) idx = i; });
    return idx;
  }, [lines, position]);

  useEffect(() => {
    if (activeIdx >= 0 && scrollRef.current && lines.length) {
      scrollRef.current.scrollTo({ y: Math.max(0, (activeIdx - 4) * 34), animated: true });
    }
  }, [activeIdx]);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>{current ? `> ${current.title}` : '> NO_TRACK'}</Text>
        <Text style={lyricsTag(playing ? C.green : C.amber)}>{playing ? '[KARAOKE_LIVE]' : '[STANDBY]'}</Text>
      </View>

      {loading ? (
        <Text style={s.muted}>FETCHING_LRC…</Text>
      ) : lines.length > 0 ? (
        <ScrollView ref={scrollRef} style={s.lyrics}>
          {lines.map((l, i) => (
            <Text
              key={i}
              style={[
                s.line,
                { fontSize: textSize, lineHeight: lineSpacing },
                i === activeIdx && { color: C.green, fontWeight: '700' as const, fontSize: Math.round(textSize * 1.2) },
                i < activeIdx && s.linePast,
              ]}
            >
              {l.text || '·'}
            </Text>
          ))}
          <View style={{ height: 200 }} />
        </ScrollView>
      ) : (
        <ScrollView style={s.lyrics}>
          <Text style={plain?.startsWith('NO') || plain?.startsWith('LYRICS') ? s.muted : s.plain}>{plain}</Text>
        </ScrollView>
      )}

      <View style={s.footer}>
        <Text style={s.time}>{fmtTime(position)}</Text>
        <Pressable hitSlop={10} onPress={toggle}>
          <Text style={s.playBtn}>{playing ? '[‖]' : '[▶]'}</Text>
        </Pressable>
        <Text style={[s.time, { color: C.muted }]}>{'LRC'}</Text>
      </View>
    </View>
  );
}

const lyricsTag = (color: string) => ({ fontFamily: F.mono, fontSize: 10, color, letterSpacing: 1 });

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, padding: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { fontFamily: F.mono, fontSize: 13, fontWeight: '700', color: C.green, flex: 1 },
  lyrics: { flex: 1 },
  line: { fontFamily: F.mono, fontSize: 14, color: C.muted, lineHeight: 34 },
  lineActive: { color: C.green, fontSize: 17, fontWeight: '700' },
  linePast: { opacity: 0.5 },
  plain: { fontFamily: F.mono, fontSize: 13, color: C.text, lineHeight: 24 },
  muted: { fontFamily: F.mono, fontSize: 12, color: C.muted, marginTop: 20 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10 },
  time: { fontFamily: F.mono, fontSize: 12, color: C.amber },
  playBtn: { fontFamily: F.mono, fontSize: 20, color: C.green, fontWeight: '700' },
});
