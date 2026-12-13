import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, Modal } from 'react-native';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { C, F, fmtTime } from '../theme/tokens';
import { G } from '../theme/glass';
import { useSkin } from '../theme/useSkin';
import { usePlayer } from '../store/player';
import { useUi } from '../store/ui';
import { CrtOverlay } from './CrtOverlay';
import { VUMeter } from './VUMeter';
import { AsciiArt } from './AsciiArt';
import { GlassPlayer } from './player/GlassPlayer';
import { OptionsSheet } from './OptionsSheet';
import { AudioOutputSheet } from './AudioOutputSheet';
import { IconBubble, IconHeadphones, IconList, SpeakerIcon } from './OrangeIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { fetchLyrics } from '../api/saavn';
import { parseLrc, activeLineIndex, type Line } from '../api/lrc';

/**
 * Full player deck — two skins:
 * BitChord terminal (matrix green) and Liquid Glass (Apple-style hero:
 * blurred artwork backdrop, big sans type, lyric line above the seekbar).
 */
export function PlayerDeck() {
  const current = usePlayer((s) => s.current);
  const expanded = usePlayer((s) => s.expanded);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const buffering = usePlayer((s) => s.buffering);
  const error = usePlayer((s) => s.error);
  const from = usePlayer((s) => s.from);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const seek = usePlayer((s) => s.seek);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const isLiked = usePlayer((s) => (s.current ? s.isLiked(s.current.id) : false));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const queueLen = usePlayer((s) => s.queue.length);
  const queueSongs = usePlayer((s) => s.queue);
  const queueIndex = usePlayer((s) => s.index);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const volume = usePlayer((s) => s.volume);
  const setVolume = usePlayer((s) => s.setVolume);
  const jumpTo = usePlayer((s) => s.jumpTo);
  const mode = useUi((s) => s.mode);
  const toggleMode = useUi((s) => s.toggleMode);
  const skin = useSkin();
  const glass = skin.isGlass;

  const [seekText, setSeekText] = useState('');
  const [asciiMode, setAsciiMode] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);

  useEffect(() => {
    if (!current || !glass) return;
    setLines([]);
    fetchLyrics(current).then(({ synced }) => { if (synced) setLines(parseLrc(synced)); }).catch(() => {});
  }, [current?.id, glass]);

  if (!current) return null;

  const lyricIdx = glass ? activeLineIndex(lines, position) : -1;
  const activeLyric = lyricIdx >= 0 ? lines[lyricIdx].text : null;
  const remaining = duration > 0 ? Math.max(0, duration - position) : 0;

  const doSeek = () => {
    const t = parseTime(seekText);
    if (t !== null) seek(t);
    setSeekText('');
  };

  return (
    <Modal visible={expanded} animationType="slide" statusBarTranslucent onRequestClose={() => setExpanded(false)}>
      <View style={[s.root, { backgroundColor: skin.bg }]} testID={glass ? 'glass-full-player' : 'bitchord-full-player'}>
        {!glass && <CrtOverlay />}

        {glass ? (
          <GlassPlayer />
        ) : (
          /* ============ BITCHORD TERMINAL DECK ============ */
          <>
            <View style={s.header}>
              <Pressable hitSlop={10} onPress={() => setExpanded(false)}>
                <Text style={[s.hbtn, { color: C.green }]}>{'[\\/]'}</Text>
              </Pressable>
              <Text style={s.headerText}>[BITCHORD_DECK_v2]</Text>
              <Pressable hitSlop={10} onPress={toggleMode}>
                <Text style={[s.hbtn, { color: C.amber }]}>[EQ*]</Text>
              </Pressable>
            </View>

            <View style={s.terminal}>
              {asciiMode ? (
                <AsciiArt uri={current.artwork} size={210} />
              ) : current.artwork ? (
                <Image source={{ uri: current.artwork }} style={s.art} contentFit="cover" />
              ) : (
                <View style={[s.art, { backgroundColor: '#000' }]} />
              )}
              <Text numberOfLines={1} style={s.title}>{'> '}{current.title}</Text>
              <Text style={s.telemetry}>ARTIST: {current.artist} | DSP: ACTIVE</Text>
              <Text style={s.telemetry2}>
                {buffering ? 'BUFFERING…' : error ? `ERR: ${error}` : playing ? 'STATUS: PLAYING' : 'STATUS: STANDBY'}
              </Text>
              <VUMeter playing={playing && !buffering} bars={9} height={22} />
            </View>

            <View style={s.seekBlock}>
              <Text style={s.barText}>{barAscii(position, duration, 22)}</Text>
              <View style={s.timeRow}>
                <Text style={s.time}>{fmtTime(position)}</Text>
                <Text style={[s.time, { color: C.muted }]}>{fmtTime(duration)}</Text>
              </View>
              <View style={s.seekRow}>
                {Array.from({ length: 20 }, (_, i) => (
                  <Pressable key={i} testID={`bitchord-seek-${i}`} style={s.seg} onPress={() => seek((duration * i) / 20)} />
                ))}
              </View>
            </View>

            <View style={s.transport}>
              <Pressable hitSlop={10} onPress={prev}>
                <Text style={s.tbtn}>{'[|◀◀]'}</Text>
              </Pressable>
              <Pressable hitSlop={10} onPress={toggle}>
                <Text style={[s.tbtn, { fontSize: 18 }]}>{playing ? '[‖ PAUSE]' : '[▶ PLAY]'}</Text>
              </Pressable>
              <Pressable hitSlop={10} onPress={next}>
                <Text style={[s.tbtn, { color: C.amber }]}>{'[▶▶|]'}</Text>
              </Pressable>
            </View>

            <View style={s.utils}>
              <Pressable hitSlop={10} onPress={() => current && toggleLike(current)}>
                <Text style={[s.ubtn, { color: isLiked ? C.red : C.green }]}>{isLiked ? '[♥ LIKED]' : '[+ LIKE]'}</Text>
              </Pressable>
              <Text style={[s.ubtn, { color: C.muted }]}>[≋ QUEUE: {queueLen}]</Text>
              <Pressable hitSlop={10} onPress={() => router.push('/lyrics')}>
                <Text style={[s.ubtn, { color: C.amber }]}>[♪ LRC]</Text>
              </Pressable>
              <Pressable hitSlop={10} onPress={() => setAsciiMode((v) => !v)}>
                <Text style={[s.ubtn, { color: asciiMode ? C.amber : C.green }]}>{asciiMode ? '[▣ ASCII_ON]' : '[▣ ASCII]'}</Text>
              </Pressable>
            </View>

            {/* sheets */}
            <OptionsSheet song={optionsOpen && current ? current : null} onClose={() => setOptionsOpen(false)} />
            <AudioOutputSheet visible={audioOpen && glass} onClose={() => setAudioOpen(false)} volume={volume} setVolume={setVolume} />

            <View style={s.console}>
              <Text style={s.consolePrompt}>{'pb@beats:~$ seek'}</Text>
              <TextInput
                style={s.consoleInput}
                value={seekText}
                onChangeText={setSeekText}
                placeholder="mm:ss"
                placeholderTextColor={C.muted}
                onSubmitEditing={doSeek}
              />
              <Pressable onPress={doSeek} hitSlop={8}>
                <Text style={s.consoleEnter}>{'[ENTER]'}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

import { asciiBar as barAscii } from '../theme/tokens';

function parseTime(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(t);
  if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  const n = parseFloat(t);
  return isFinite(n) ? n : null;
}

const s = StyleSheet.create({
  root: { flex: 1, paddingBottom: 28, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerText: { fontFamily: F.mono, fontSize: 13, fontWeight: '700', color: C.green, letterSpacing: 1 },
  hbtn: { fontFamily: F.mono, fontSize: 16, fontWeight: '700' },
  terminal: {
    backgroundColor: '#050805',
    borderWidth: 1.2,
    borderColor: C.greenDim,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  art: { width: 210, height: 210, borderRadius: 8, borderWidth: 1, borderColor: C.green },
  title: { fontFamily: F.mono, fontSize: 16, fontWeight: '700', color: C.green, alignSelf: 'stretch', textAlign: 'center' },
  telemetry: { fontFamily: F.mono, fontSize: 11, color: C.amber, textAlign: 'center' },
  telemetry2: { fontFamily: F.mono, fontSize: 10, color: C.muted },
  seekBlock: { gap: 4 },
  barText: { fontFamily: F.mono, fontSize: 13, color: C.green, textAlign: 'center' },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontFamily: F.mono, fontSize: 11, color: C.amber },
  seekRow: { flexDirection: 'row', height: 26, marginTop: 4 },
  seg: { flex: 1 },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22 },
  tbtn: { fontFamily: F.mono, fontSize: 16, fontWeight: '700', color: C.green },
  utils: { flexDirection: 'row', justifyContent: 'center', gap: 20 },
  ubtn: { fontFamily: F.mono, fontSize: 13, fontWeight: '700' },
  console: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: C.greenDim,
    borderRadius: 8,
    padding: 10,
    backgroundColor: '#000',
    marginTop: 'auto',
  },
  consolePrompt: { fontFamily: F.mono, fontSize: 11, color: C.amber },
  consoleInput: { flex: 1, fontFamily: F.mono, fontSize: 12, color: C.green, padding: 0 },
  consoleEnter: { fontFamily: F.mono, fontSize: 11, color: C.green, fontWeight: '700' },
});

const g = StyleSheet.create({
  flex: { flex: 1 },
  captionWrap: { position: 'absolute', top: 54, left: 0, right: 0, alignItems: 'center', gap: 10 },
  handle: { width: 42, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  caption: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.85)', letterSpacing: 0.2 },
  hero: { height: '40%', width: '100%', overflow: 'hidden' },
  heroArt: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  art: { width: 300, height: 300, borderRadius: 20 },
  bestPart: {
    alignSelf: 'center',
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingVertical: 9,
  },
  bestPartText: { fontSize: 14, fontWeight: '700', color: '#fff' },
  queuePanel: { flex: 1, marginTop: 20, borderRadius: 20, backgroundColor: G.panel, borderWidth: 1, borderColor: G.border, overflow: 'hidden', padding: 14 },
  queueHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  queueTitle: { fontSize: 19, fontWeight: '800', color: G.text },
  queueClose: { fontSize: 18, color: G.muted, paddingHorizontal: 8 },
  autoRow: { borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.07)', padding: 10, marginBottom: 10 },
  autoTitle: { fontSize: 14, fontWeight: '700', color: G.text },
  autoSub: { fontSize: 11, color: G.muted, marginTop: 2 },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 10 },
  queueRowActive: { backgroundColor: 'rgba(255,255,255,0.10)' },
  queueArt: { width: 44, height: 44, borderRadius: 8 },
  queueSong: { fontSize: 14, fontWeight: '700', color: G.text },
  queueArtist: { fontSize: 12, color: G.muted, marginTop: 2 },
  queueIdx: { fontFamily: F.mono, fontSize: 11, color: G.muted, width: 22, textAlign: 'right' },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 84, marginTop: 16 },

  actionIcon: { fontSize: 21 },
  deviceLabel: { textAlign: 'center', fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.62)', marginTop: 12 },
  homeIndicator: { alignSelf: 'center', width: 130, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)', marginTop: 10, marginBottom: 4 },
  volRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  volBar: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.25)', justifyContent: 'center' },
  volFillTrack: { height: 10, justifyContent: 'center' },
  volFill: { height: 8, borderRadius: 4 },
  volHitRow: { position: 'absolute', left: 0, right: 0, top: -8, bottom: -8, flexDirection: 'row' },
  volSeg: { flex: 1 },
  volIcon: { fontSize: 15 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 },
  title: { fontSize: 28, fontWeight: '800', color: G.text },
  artist: { fontSize: 19, fontWeight: '500', color: 'rgba(255,238,224,0.72)', marginTop: 4 },
  circle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: G.panel,
    borderWidth: 1,
    borderColor: G.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleIcon: { fontSize: 22, fontWeight: '700' },
  lyricRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lyricNote: { fontSize: 17, color: 'rgba(255,255,255,0.8)' },
  lyricText: { flex: 1, fontSize: 16, fontWeight: '600', color: 'rgba(255,240,225,0.66)' },
  lyricChevron: { fontSize: 20, color: 'rgba(255,255,255,0.5)', fontWeight: '700' },
  lyricHint: { fontSize: 12, color: 'rgba(255,255,255,0.55)' },
  trackOuter: { height: 30, justifyContent: 'center' },
  trackBgWrap: { position: 'absolute', left: 0, right: 0, height: 7, borderRadius: 4, overflow: 'hidden' },
  trackBg: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  trackFill: { position: 'absolute', left: 0, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.96)' },
  thumb: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff', marginLeft: -7 },
  time: { fontSize: 15, fontWeight: '700', color: '#fff', marginTop: 6 },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 64, marginTop: 20 },
  tIcon: { fontSize: 30, color: G.text, fontWeight: '700' },
});
