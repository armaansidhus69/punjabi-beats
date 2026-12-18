import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Polygon, Rect } from 'react-native-svg';
import { fmtTime } from '../src/theme/tokens';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { useScale } from '../src/theme/layout';
import { fetchLyricsCached, formatOffsetMs, useLyricsOffsets } from '../src/store/lyricsCache';
import { activeLineIndex, parseLrc, seekTimeForLine, type Line } from '../src/api/lrc';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';
import { Background } from '../src/components/player/Background';
import { useCoverBrightness } from '../src/components/player/useCoverBrightness';
import { AnimatedHeart } from '../src/components/AnimatedHeart';

export default function Lyrics() {
  const current = usePlayer((s) => s.current);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const buffering = usePlayer((s) => s.buffering);
  const toggle = usePlayer((s) => s.toggle);
  const seek = usePlayer((s) => s.seek);
  const playing = usePlayer((s) => s.playing);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const isLiked = usePlayer((s) => (s.current ? s.isLiked(s.current.id) : false));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const [lines, setLines] = useState<Line[]>([]);
  const [plain, setPlain] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const lineYRef = useRef<Record<number, number>>({});
  const viewHRef = useRef(0);
  const lastActiveIdxRef = useRef(-1);
  const textSize = useUi((s) => s.lyricsTextSize);
  const lineSpacing = useUi((s) => s.lyricsLineSpacing);
  const offsetMs = useLyricsOffsets((s) => (current ? (s.offsets[current.id] ?? 0) : 0));
  const bright = useCoverBrightness(current?.artwork);
  const k = useScale();

  useEffect(() => {
    if (!current) return;
    let alive = true;
    setLoading(true);
    setLines([]);
    setPlain(null);
    setNotFound(false);
    lineYRef.current = {};
    lastActiveIdxRef.current = -1;
    fetchLyricsCached(current)
      .then(({ synced, plain: p }) => {
        if (!alive) return;
        if (synced) {
          const parsed = parseLrc(synced);
          if (parsed.length > 0) setLines(parsed);
          else if (p) setPlain(p);
          else setNotFound(true);
        } else if (p) {
          setPlain(p);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (alive) setNotFound(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [current?.id]);

  const activeIdx = useMemo(() => {
    const next = activeLineIndex(lines, position, offsetMs, {
      prevIndex: lastActiveIdxRef.current,
      buffering,
    });
    lastActiveIdxRef.current = next;
    return next;
  }, [lines, position, offsetMs, buffering]);

  useEffect(() => {
    if (activeIdx >= 0 && scrollRef.current && lines.length) {
      const measuredY = lineYRef.current[activeIdx];
      const targetY =
        typeof measuredY === 'number' && viewHRef.current > 0
          ? Math.max(0, measuredY - viewHRef.current * 0.35)
          : Math.max(0, (activeIdx - 3) * (lineSpacing + 14));
      scrollRef.current.scrollTo({ y: targetY, animated: true });
    }
  }, [activeIdx, lineSpacing, lines.length]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={s.root}>
      {current?.artwork ? (
        <>
          <Background uri={current.artwork} bright={bright} />
          <LinearGradient
            colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.72)']}
            locations={[0, 0.5, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        </>
      ) : null}

      <View style={[s.header, { paddingHorizontal: 20 * k, paddingTop: 14 * k, paddingBottom: 12 * k, gap: 12 * k }]}>
        <Pressable
          hitSlop={10}
          accessibilityLabel="Back"
          onPress={goBack}
          style={({ pressed }) => [
            s.backBtn,
            { width: 36 * k, height: 36 * k, borderRadius: 18 * k },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>

        {current ? (
          <Pressable
            onPress={() => {
              goBack();
              setExpanded(true);
            }}
            style={s.trackRow}
          >
            {current.artwork ? (
              <Image source={{ uri: current.artwork }} style={{ width: 40 * k, height: 40 * k, borderRadius: 8 * k }} contentFit="cover" />
            ) : (
              <View style={{ width: 40 * k, height: 40 * k, borderRadius: 8 * k, backgroundColor: 'rgba(255,255,255,0.12)' }} />
            )}
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>{current.title}</Text>
              <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: 'rgba(255,255,255,0.65)', marginTop: 1 }}>{current.artist}</Text>
            </View>
          </Pressable>
        ) : (
          <View style={s.trackRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>NO_TRACK</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 1 }}>Play a song to view lyrics</Text>
            </View>
          </View>
        )}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
          {current && (
            <Pressable
              hitSlop={10}
              testID="lyrics-heart"
              onPress={() => toggleLike(current)}
              style={({ pressed }) => [
                s.likeBtn,
                { width: 34 * k, height: 34 * k, borderRadius: 17 * k },
                pressed && { opacity: 0.7 },
              ]}
            >
              <AnimatedHeart liked={isLiked} size={18 * k} trackKey={current.id} unlikedColor="#FFFFFF" />
            </Pressable>
          )}
          <View style={[s.badge, { paddingHorizontal: 10 * k, paddingVertical: 5 * k, borderRadius: 999 }]}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: lines.length ? '#FFFFFF' : 'rgba(255,255,255,0.65)' }}>
              {lines.length ? (offsetMs !== 0 ? `Synced · ${formatOffsetMs(offsetMs)}` : 'Synced') : plain ? 'Plain' : 'Lyrics'}
            </Text>
          </View>
        </View>
      </View>

      <View style={s.body} onLayout={(e) => { viewHRef.current = e.nativeEvent.layout.height; }}>
        {!current ? (
          <View style={s.emptyState}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: 'rgba(255,255,255,0.7)' }}>Nothing playing</Text>
            <Text style={{ fontFamily: FONT, fontSize: 13 * k, color: '#8E8E93', marginTop: 6 * k }}>
              Start a track from Home or Search to see synced lyrics.
            </Text>
          </View>
        ) : loading ? (
          <View style={s.emptyState}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.65)', marginTop: 12 * k }}>Loading lyrics…</Text>
          </View>
        ) : notFound ? (
          <View style={s.emptyState} testID="lyrics-not-found">
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 17 * k, color: '#FFFFFF' }}>No lyrics found</Text>
            <Text style={{ fontFamily: FONT, fontSize: 13 * k, color: 'rgba(255,255,255,0.6)', marginTop: 6 * k, textAlign: 'center' }}>
              {`No synced or plain lyrics matched "${current.title}" on LRCLIB.`}
            </Text>
          </View>
        ) : lines.length > 0 ? (
          <ScrollView
            ref={scrollRef}
            style={s.lyrics}
            contentContainerStyle={{ paddingHorizontal: 18 * k, paddingTop: 18 * k, paddingBottom: 72 * k }}
            showsVerticalScrollIndicator={false}
          >
            {lines.map((l, i) => {
              const isActive = i === activeIdx;
              const dist = activeIdx >= 0 ? Math.abs(i - activeIdx) : 0;
              const blurPx = dist === 0 ? 0 : Math.min(3.5, dist * 0.85);
              const lineOpacity = isActive ? 1 : dist === 1 ? 0.58 : dist === 2 ? 0.38 : 0.24;
              const nextT = lines[i + 1]?.t ?? (duration > 0 ? duration : l.t + 4);
              const curT = position + offsetMs / 1000;
              const lineSpan = Math.max(0.4, nextT - l.t);
              const progress = isActive ? Math.max(0, Math.min(1, (curT - l.t) / lineSpan)) : 0;
              const words = (l.text || '•••').split(' ');
              const litWords = isActive ? Math.max(1, Math.ceil(progress * words.length)) : 0;
              const webStyle =
                Platform.OS === 'web'
                  ? ({
                      filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
                      transition: 'filter 0.35s ease, opacity 0.35s ease, transform 0.35s ease',
                    } as Record<string, string>)
                  : undefined;

              return (
                <Pressable
                  key={i}
                  testID={isActive ? 'lyrics-line-active' : `lyrics-line-${i}`}
                  onLayout={(e) => { lineYRef.current[i] = e.nativeEvent.layout.y; }}
                  onPress={() => seek(seekTimeForLine(l.t, offsetMs))}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 12 * k,
                      paddingVertical: 11 * k,
                      opacity: pressed ? 0.75 : lineOpacity,
                      transform: [{ scale: isActive ? 1.02 : 0.97 }],
                    },
                    webStyle,
                  ]}
                >
                  {isActive ? (
                    <Text
                      style={{
                        fontFamily: FONT_BOLD,
                        fontSize: Math.round(textSize * 1.32),
                        lineHeight: Math.round(lineSpacing * 1.24),
                        textShadowColor: 'rgba(255,255,255,0.35)',
                        textShadowOffset: { width: 0, height: 0 },
                        textShadowRadius: 12,
                      }}
                    >
                      {words.map((w, wi) => (
                        <Text
                          key={wi}
                          style={{
                            color: wi < litWords ? '#FFFFFF' : 'rgba(255,255,255,0.42)',
                          }}
                        >
                          {wi < words.length - 1 ? `${w} ` : w}
                        </Text>
                      ))}
                    </Text>
                  ) : (
                    <Text
                      style={{
                        fontFamily: FONT_BOLD,
                        fontSize: Math.round(textSize * 1.06),
                        lineHeight: Math.round(lineSpacing * 1.08),
                        color: '#FFFFFF',
                      }}
                    >
                      {l.text || '•••'}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <ScrollView
            style={s.lyrics}
            contentContainerStyle={{ paddingHorizontal: 24 * k, paddingTop: 18 * k, paddingBottom: 72 * k }}
            showsVerticalScrollIndicator={false}
          >
            <Text style={{ fontFamily: FONT_MED, fontSize: textSize, lineHeight: lineSpacing, color: 'rgba(255,255,255,0.82)' }}>
              {plain}
            </Text>
          </ScrollView>
        )}
      </View>

      <View style={[s.footer, { paddingHorizontal: 24 * k, paddingVertical: 14 * k }]}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: 'rgba(255,255,255,0.75)', width: 52 * k }}>
          {fmtTime(position)}
        </Text>
        <Pressable
          hitSlop={12}
          onPress={toggle}
          style={({ pressed }) => [
            s.playCircle,
            { width: 48 * k, height: 48 * k, borderRadius: 24 * k },
            pressed && { opacity: 0.75 },
          ]}
        >
          {playing ? (
            <Svg width={18 * k} height={20 * k} viewBox="0 0 24 24">
              <Rect x="5" y="4" width="5" height="16" rx="2" fill="#FFFFFF" />
              <Rect x="14" y="4" width="5" height="16" rx="2" fill="#FFFFFF" />
            </Svg>
          ) : (
            <Svg width={18 * k} height={20 * k} viewBox="0 0 24 24">
              <Polygon points="6,4 20,12 6,20" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={2} strokeLinejoin="round" />
            </Svg>
          )}
        </Pressable>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: 'rgba(255,255,255,0.55)', width: 52 * k, textAlign: 'right' }}>
          {duration > 0 ? `-${fmtTime(Math.max(0, duration - position))}` : '00:00'}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.10)' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  trackRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  likeBtn: { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  lyrics: { flex: 1 },
  activeLineBox: { backgroundColor: 'rgba(255,255,255,0.12)' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  playCircle: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
