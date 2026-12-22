import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { FONT, FONT_MED, FONT_SEMI, FONT_BOLD } from '../../theme/fonts';
import { usePlayer } from '../../store/player';
import { useUi } from '../../store/ui';
import { fetchLyricsCached, useLyricsOffsets } from '../../store/lyricsCache';
import { parseLrc, activeLineIndex, type Line } from '../../api/lrc';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { Background } from './Background';
import { Artwork } from './Artwork';
import { useCoverBrightness } from './useCoverBrightness';
import { useCoverTint } from './useCoverTint';
import { TrackInfo } from './TrackInfo';
import { ProgressBar, ProgressTimes } from './ProgressBar';
import { Controls } from './Controls';
import { VolumeBar } from './VolumeBar';
import { BottomActions } from './BottomActions';
import { QueueView } from './QueueView';
import { OptionsSheet } from '../OptionsSheet';
import { SleepTimerBadge } from '../SleepTimerBadge';
import { ToastHost } from '../ToastHost';
import { AudioOutputSheet } from '../AudioOutputSheet';

/**
 * Liquid Glass player — layout per 393×873 dp spec.
 * All controls absolutely anchored by y-center, scaled to the live screen.
 */
export function GlassPlayer() {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const buffering = usePlayer((s) => s.buffering);
  const from = usePlayer((s) => s.from);
  const volume = usePlayer((s) => s.volume);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const swipeToSkip = useUi((s) => s.swipeToSkip);
  const seek = usePlayer((s) => s.seek);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const outputDeviceName = usePlayer((s) => s.outputDeviceName);
  const queue = usePlayer((s) => s.queue);
  const queueIndex = usePlayer((s) => s.index);
  const jumpTo = usePlayer((s) => s.jumpTo);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const moveQueue = usePlayer((s) => s.moveQueue);

  const bright = useCoverBrightness(current?.artwork);
  const tint = useCoverTint(current?.artwork);
  const [lines, setLines] = useState<Line[]>([]);
  const lastLyricIdxRef = useRef(-1);
  const offsetMs = useLyricsOffsets((s) => (current ? (s.offsets[current.id] ?? 0) : 0));
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  // Desktop web: centred 9:20 frame that fits the window. Phones fill the full (dvh) screen.
  const { width: winW, height: winH } = useWindowDimensions();
  const framed = Platform.OS === 'web' && winW >= 600;
  const H = framed ? Math.min(winH, (winW * 20) / 9) : winH;
  const W = framed ? (H * 9) / 20 : winW;
  const S = Math.min(W / 358, H / 795);
  const pad = 30 * (W / 358);

  useEffect(() => {
    if (!current) return;
    lastLyricIdxRef.current = -1;
    setLines([]);
    fetchLyricsCached(current).then(({ synced }) => { if (synced) setLines(parseLrc(synced)); }).catch(() => {});
  }, [current?.id]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) =>
          swipeToSkip && !queueOpen && Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderRelease: (_evt, g) => {
          if (!swipeToSkip || queueOpen) return;
          if (g.dx <= -50) next();
          else if (g.dx >= 50) prev();
        },
      }),
    [swipeToSkip, queueOpen, next, prev],
  );

  if (!current) return null;

  const lyricIdx = activeLineIndex(lines, position, offsetMs, {
    prevIndex: lastLyricIdxRef.current,
    buffering,
  });
  lastLyricIdxRef.current = lyricIdx;
  const activeLyric = lyricIdx >= 0 ? (lines[lyricIdx]?.text ?? null) : null;

  /** anchor by centre: pct = fraction of player height (0–1), h = element height in base px */
  const A = (pct: number, h: number) => ({ top: pct * H - (h * S) / 2 });
  const openLyrics = () => {
    setExpanded(false);
    router.push('/lyrics');
  };

  return (
    <View
      {...panResponder.panHandlers}
      style={[framed ? { position: 'absolute', left: (winW - W) / 2, top: (winH - H) / 2, width: W, height: H, borderRadius: 28 } : StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onStartShouldSetResponder={() => false}
    >
      {/* L1+L2 */}
      <Background uri={current.artwork} bright={bright} />
      {/* L3 — clean artwork, 3:4, gradient-masked fog */}
      {!queueOpen && <Artwork uri={current.artwork} width={W} height={H * 0.6} />}
      {/* dark gradient under text + controls: keeps text readable even on bright covers */}
      <LinearGradient
        colors={[
          'rgba(0,0,0,0)',
          bright ? 'rgba(0,0,0,0.44)' : 'rgba(0,0,0,0.32)',
          bright ? 'rgba(0,0,0,0.62)' : 'rgba(0,0,0,0.48)',
        ]}
        locations={[0.38, 0.58, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {/* top gradient: dark scrim behind handle + caption */}
      <LinearGradient
        colors={[bright ? 'rgba(0,0,0,0.48)' : 'rgba(0,0,0,0.34)', 'rgba(0,0,0,0)']}
        locations={[0, 1]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 110 }}
        pointerEvents="none"
      />

      {/* L4 — controls */}
      {/* drag handle y=49 */}
      <View style={[{ position: 'absolute', alignSelf: 'center', width: 42 * S, height: 5 * S, borderRadius: 3 * S, backgroundColor: 'rgba(255,255,255,0.55)' }, A(0.056, 5)]} />
      <Pressable testID="player-close" style={[StyleSheet.absoluteFill, { zIndex: 1 }]} onPress={() => setExpanded(false)} />

      {/* controls layer — above background/gradient/fade; box-none so empty space still collapses */}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
      <Pressable
        hitSlop={10}
        accessibilityLabel="Minimize player"
        onPress={() => setExpanded(false)}
        style={({ pressed }) => [
          {
            position: 'absolute',
            left: pad,
            top: A(0.068, 32).top,
            width: 32 * S,
            height: 32 * S,
            borderRadius: 16 * S,
            backgroundColor: 'rgba(0,0,0,0.28)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.18)',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
          },
          pressed && { opacity: 0.7 },
        ]}
      >
        <Svg width={16 * S} height={16 * S} viewBox="0 0 24 24">
          <Path d="M6 9l6 6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Pressable>
      {/* caption y=67 — constrained away from collapse chevron on narrow screens */}
      {!queueOpen && <Text
        numberOfLines={1}
        style={[{ position: 'absolute', left: pad + 38 * S, right: pad + 38 * S, textAlign: 'center', fontFamily: FONT_SEMI, fontSize: 12 * S, color: 'rgba(255,255,255,0.9)' }, A(0.077, 15)]}
      >
        Playing from {from}
      </Text>}

      {queueOpen ? (
        <QueueView
          W={W}
          H={H}
          S={W / 393}
          pad={33 * (W / 393)}
          current={current}
          queue={queue}
          index={queueIndex}
          autoplay={autoplay}
          shuffle={shuffle}
          repeat={repeat}
          playing={playing}
          position={position}
          duration={duration}
          volume={volume}
          activeLyric={activeLyric}
          onAutoplay={() => setAutoplay(!autoplay)}
          onShuffle={toggleShuffle}
          onRepeat={cycleRepeat}
          onJump={jumpTo}
          onMove={moveQueue}
          onMore={() => setOptionsOpen(true)}
          onAddToPlaylist={() => setOptionsOpen(true)}
          onLyrics={openLyrics}
          onToggle={toggle}
          onPrev={prev}
          onNext={next}
          onSeek={seek}
          onVolume={setVolume}
          onClose={() => setQueueOpen(false)}
        />
      ) : (
        <>
          {/* title 49% / artist 52% / ⋯ centred between */}
          <TrackInfo
            title={current.title}
            artist={current.artist}
            onMore={() => setOptionsOpen(true)}
            song={current}
            scale={S}
            pad={pad}
            titleTop={A(0.49, 26).top}
            artistTop={A(0.52, 26).top}
            moreTop={A(0.505, 36).top}
          />

          {/* lyric line y=519 */}
          <Pressable onPress={openLyrics} style={[{ position: 'absolute', left: pad, right: pad }, A(0.595, 24)]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * S }}>
              <Text style={{ fontFamily: FONT, fontSize: 17 * S, color: 'rgba(255,255,255,0.85)' }}>♫</Text>
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_MED, fontSize: 17 * S, color: 'rgba(255,255,255,0.75)' }}>
                {activeLyric || (queue.length ? `${queue.length} tracks in queue` : 'Instrumental')}
              </Text>
              <Text style={{ fontFamily: FONT, fontSize: 18 * S, color: 'rgba(255,255,255,0.5)' }}>›</Text>
            </View>
          </Pressable>

          {/* progress bar 63% */}
          <View style={[{ position: 'absolute', left: pad, right: pad }, A(0.63, 30)]}>
            <ProgressBar position={position} duration={duration} onSeek={seek} scale={S} />
          </View>
          {/* times 65% */}
          <View style={[{ position: 'absolute', left: pad, right: pad }, A(0.65, 16)]}>
            <ProgressTimes position={position} duration={duration} scale={S} />
          </View>

          {/* transport y=641 */}
          <View style={[{ position: 'absolute', left: 0, right: 0 }, A(0.735, 52)]}>
            <Controls playing={playing} canPrev={queue.length > 1} onPrev={prev} onToggle={toggle} onNext={next} scale={S} width={W} />
          </View>

          {/* volume y=722 */}
          <View style={[{ position: 'absolute', left: 0, right: 0 }, A(0.83, 26)]}>
            <VolumeBar volume={volume} onVolume={setVolume} scale={S} />
          </View>

          {/* bottom actions y=770 */}
          <View style={[{ position: 'absolute', left: 0, right: 0 }, A(0.88, 30)]}>
            <BottomActions onLyrics={openLyrics} onOutput={() => setAudioOpen(true)} onQueue={() => setQueueOpen(true)} queueActive={false} scale={S} width={W} bright={bright} />
          </View>

          {/* device name y=821 */}
          <View style={[{ position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 4 * S }, A(0.92, 36)]}>
            <SleepTimerBadge scale={S} />
            <Pressable testID="player-this-device" onPress={() => setAudioOpen(true)} hitSlop={8}>
              <Text numberOfLines={1} style={{ textAlign: 'center', fontFamily: FONT_MED, fontSize: 12 * S, color: 'rgba(255,255,255,0.58)', maxWidth: W - 48 }}>
                {outputDeviceName}
              </Text>
            </Pressable>
          </View>
        </>
      )}

      </View>

      <OptionsSheet song={optionsOpen ? current : null} onClose={() => setOptionsOpen(false)} width={W} height={H} tint={tint} />
      <AudioOutputSheet visible={audioOpen} onClose={() => setAudioOpen(false)} volume={volume} setVolume={setVolume} />
      <ToastHost insidePlayer />
    </View>
  );
}

