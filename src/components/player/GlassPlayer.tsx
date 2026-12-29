import { useEffect, useMemo, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FONT, FONT_MED, FONT_SEMI, FONT_BOLD } from '../../theme/fonts';
import { fmtTime } from '../../theme/tokens';
import { AnimatedHeart } from '../AnimatedHeart';
import { useDoubleTapGesture } from '../useDoubleTapGesture';
import { NowPlayingBars } from '../NowPlayingBars';
import { PillBox } from './Pill';
import { usePlayer } from '../../store/player';
import type { Song } from '../../api/saavn';
import { useUi } from '../../store/ui';
import { fetchLyricsCached, useLyricsOffsets } from '../../store/lyricsCache';
import { parseLyrics, type Line } from '../../api/lrc';
import { useActiveLineIndex } from '../../store/livePosition';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { Background } from './Background';
import { Artwork } from './Artwork';
import { useCoverBrightness } from './useCoverBrightness';
import { useCoverTint } from './useCoverTint';
import { TrackInfo } from './TrackInfo';
import { ProgressBar, ProgressTimes } from './ProgressBar';
import { Controls } from './Controls';
import { UtilityBar } from './UtilityBar';
import { QueueSheet } from './QueueSheet';
import { PlayerMenuSheet } from './PlayerMenuSheet';
import { SleepTimerSheet } from './SleepTimerSheet';
import { QueueView } from './QueueView';
import { OptionsSheet } from '../OptionsSheet';
import { ToastHost } from '../ToastHost';
import { AudioOutputSheet } from '../AudioOutputSheet';
import { ShareCardModal } from '../ShareCardModal';

/**
 * Liquid Glass player — layout per 393×873 dp spec.
 * All controls absolutely anchored by y-center, scaled to the live screen.
 */
export function GlassPlayer() {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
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
  const removeQueueIndices = usePlayer((s) => s.removeQueueIndices);
  const crossfadeSeconds = usePlayer((s) => s.crossfadeSeconds);
  const setCrossfadeSeconds = usePlayer((s) => s.setCrossfadeSeconds);
  const sleepActive = usePlayer((s) => s.sleepTimerEndAt !== null || s.sleepTimerEndOfTrack);
  const isLiked = usePlayer((s) => (current ? s.isLiked(current.id) : false));
  const toggleLike = usePlayer((s) => s.toggleLike);

  const bright = useCoverBrightness(current?.artwork);
  const tint = useCoverTint(current?.artwork);
  const [lines, setLines] = useState<Line[]>([]);
  const offsetMs = useLyricsOffsets((s) => (current ? (s.offsets[current.id] ?? 0) : 0));
  // Live-synced active line: re-evaluates against the extrapolated playback clock
  // and only re-renders when the line itself changes (exact LRC/JSON timestamps).
  const lyricIdx = useActiveLineIndex(lines, offsetMs);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueSheetOpen, setQueueSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [desktopTab, setDesktopTab] = useState<'lyrics' | 'queue'>('queue');

  // Heart: single tap toggles the like, double tap opens the Add to playlist menu.
  const { handlePress: handleHeartPress } = useDoubleTapGesture<Song | null>({
    onSingleTap: (song) => song && toggleLike(song),
    onDoubleTap: () => setOptionsOpen(true),
    getValue: () => current,
  });

  // Desktop web (>= 780px): full-window 2-column Liquid Glass layout (no black bars).
  // Medium web (600–779px): full-bleed blurred background with centered 9:20 glass card.
  const { width: winW, height: winH } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && winW >= 780;
  const framed = Platform.OS === 'web' && !isDesktop && winW >= 600;
  const H = framed ? Math.min(winH, (winW * 20) / 9) : winH;
  const W = framed ? (H * 9) / 20 : winW;
  const S = Math.min(W / 358, H / 795);
  const pad = 30 * (W / 358);

  useEffect(() => {
    if (!current) return;
    let alive = true;
    setLines([]);
    fetchLyricsCached(current)
      .then(({ synced }) => {
        if (alive && synced) setLines(parseLyrics(synced));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [current]);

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

  const activeLyric = lyricIdx >= 0 ? (lines[lyricIdx]?.text ?? null) : null;

  /** anchor by centre: pct = fraction of player height (0–1), h = element height in base px */
  const A = (pct: number, h: number) => ({ top: pct * H - (h * S) / 2 });
  const openLyrics = () => {
    setExpanded(false);
    router.push('/lyrics');
  };
  const sourceLabel = from?.trim() || current.album?.trim() || 'Punjabi Beats';

  if (isDesktop) {
    const colW = Math.min(430, Math.max(320, winW * 0.4));
    const artSize = Math.min(colW - 16, Math.max(200, winH - 390));
    const ds = Math.min(1.05, Math.max(0.84, colW / 380));
    return (
      <View style={StyleSheet.absoluteFill} testID="glass-desktop-player">
        <Background uri={current.artwork} bright={bright} />
        <LinearGradient
          colors={[
            bright ? 'rgba(0,0,0,0.42)' : 'rgba(0,0,0,0.30)',
            bright ? 'rgba(0,0,0,0.68)' : 'rgba(0,0,0,0.56)',
          ]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Top bar: minimize chevron · playing-from name · three-dots menu */}
        <View style={{ height: 60, paddingHorizontal: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 10 }}>
          <Pressable
            hitSlop={10}
            accessibilityLabel="Minimize player"
            onPress={() => setExpanded(false)}
            style={({ pressed }) => [
              {
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: 'rgba(255,255,255,0.10)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.18)',
                alignItems: 'center',
                justifyContent: 'center',
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path d="M6 9l6 6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>

          <View pointerEvents="none" style={{ position: 'absolute', left: 92, right: 92, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 10.5, lineHeight: 13, letterSpacing: 0.5, color: 'rgba(255,255,255,0.55)' }}>
              Playing from
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5, lineHeight: 17, color: 'rgba(255,255,255,0.92)' }}>
              {sourceLabel}
            </Text>
          </View>

          <Pressable
            testID="player-menu"
            accessibilityLabel="Track options"
            onPress={() => setMenuOpen(true)}
            style={({ pressed }) => [
              {
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: 'rgba(255,255,255,0.10)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.18)',
                alignItems: 'center',
                justifyContent: 'center',
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Circle cx="12" cy="5" r="1.9" fill="#FFFFFF" />
              <Circle cx="12" cy="12" r="1.9" fill="#FFFFFF" />
              <Circle cx="12" cy="19" r="1.9" fill="#FFFFFF" />
            </Svg>
          </Pressable>
        </View>

        {/* 2-Column Body */}
        <View style={{ flex: 1, flexDirection: 'row', gap: 36, paddingHorizontal: 36, paddingBottom: 28, alignItems: 'center', justifyContent: 'center' }}>
          {/* Left Column: Artwork + Info + Controls */}
          <View style={{ width: colW, alignItems: 'center', gap: 14 }}>
            <View
              style={{
                width: artSize,
                height: artSize,
                borderRadius: 20,
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.18)',
                backgroundColor: 'rgba(255,255,255,0.05)',
              }}
            >
              {current.artwork ? (
                <Image source={{ uri: current.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : null}
            </View>

            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 20, color: '#FFFFFF' }}>
                  {current.title}
                </Text>
                <Pressable
                  onPress={() => {
                    const name = current.artist.trim();
                    if (!name) return;
                    setExpanded(false);
                    router.push({ pathname: '/artist', params: { name } });
                  }}
                >
                  <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 15, color: 'rgba(255,220,190,0.78)', marginTop: 2 }}>
                    {current.artist}
                  </Text>
                </Pressable>
              </View>
              <PillBox radius={18} style={{ width: 36, height: 36 }} testID="player-heart">
                <Pressable onPress={handleHeartPress} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} testID="player-heart-button">
                  <AnimatedHeart liked={isLiked} size={18} trackKey={current.id} unlikedColor="#FFFFFF" />
                </Pressable>
              </PillBox>
            </View>

            <View style={{ width: '100%', gap: 6 }}>
              <ProgressBar position={position} duration={duration} onSeek={seek} scale={ds} />
              <ProgressTimes position={position} duration={duration} scale={ds} />
            </View>

            <View style={{ width: '100%' }}>
              <Controls
                playing={playing}
                canPrev={queue.length > 1}
                onPrev={prev}
                onToggle={toggle}
                onNext={next}
                scale={ds}
                width={colW}
                shuffle={shuffle}
                onShuffle={toggleShuffle}
                repeat={repeat}
                onRepeat={cycleRepeat}
                sleepActive={sleepActive}
                onSleep={() => setSleepOpen(true)}
              />
            </View>

            <View style={{ width: '100%', alignItems: 'center', gap: 12 }}>
              <UtilityBar
                width={colW}
                scale={ds}
                deviceName={outputDeviceName}
                onDevice={() => setAudioOpen(true)}
                onShare={() => setShareOpen(true)}
                onQueue={() => setDesktopTab('queue')}
                onMenu={() => setMenuOpen(true)}
                queueActive={desktopTab === 'queue'}
                bright={bright}
              />
            </View>
          </View>

          {/* Right Column: Glass Panel (Lyrics / Queue) */}
          <View
            style={{
              flex: 1,
              maxWidth: 520,
              height: '100%',
              maxHeight: Math.max(360, winH - 110),
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderRadius: 22,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.14)',
              overflow: 'hidden',
            }}
          >
            {/* Panel Header Tabs */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.10)' }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['queue', 'lyrics'] as const).map((tab) => {
                  const active = desktopTab === tab;
                  return (
                    <Pressable
                      key={tab}
                      onPress={() => setDesktopTab(tab)}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        borderRadius: 999,
                        backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                      }}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: active ? '#111111' : '#FFFFFF' }}>
                        {tab === 'queue' ? `Up Next (${queue.length})` : `Lyrics${lines.length ? ` (${lines.length})` : ''}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {desktopTab === 'lyrics' ? (
                <Pressable onPress={openLyrics}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12.5, color: 'rgba(255,255,255,0.72)' }}>Full screen ›</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Panel Content */}
            {desktopTab === 'lyrics' ? (
              <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} showsVerticalScrollIndicator={false}>
                {lines.length === 0 ? (
                  <View style={{ paddingVertical: 40, alignItems: 'center', gap: 10 }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: 'rgba(255,255,255,0.7)' }}>
                      No synced lyrics loaded
                    </Text>
                    <Pressable
                      onPress={openLyrics}
                      style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: '#FFFFFF' }}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: '#111111' }}>Open Lyrics View</Text>
                    </Pressable>
                  </View>
                ) : (
                  lines.map((line, idx) => {
                    const active = idx === lyricIdx;
                    return (
                      <Pressable key={`${line.t}-${idx}`} onPress={() => seek(line.t)}>
                        <Text
                          style={{
                            fontFamily: active ? FONT_BOLD : FONT_MED,
                            fontSize: active ? 20 : 16,
                            lineHeight: active ? 28 : 24,
                            color: active ? '#FFFFFF' : 'rgba(255,255,255,0.45)',
                          }}
                        >
                          {line.text || '♪'}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            ) : (
              <ScrollView contentContainerStyle={{ padding: 12, gap: 4 }} showsVerticalScrollIndicator={false}>
                {queue.map((item, idx) => {
                  const isCurr = idx === queueIndex;
                  return (
                    <Pressable
                      key={`${item.id}-${idx}`}
                      onPress={() => jumpTo(idx)}
                      style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: 12,
                          backgroundColor: isCurr ? 'rgba(255,196,106,0.14)' : 'transparent',
                          borderWidth: 1,
                          borderColor: isCurr ? 'rgba(255,196,106,0.32)' : 'transparent',
                        },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <View style={{ width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                        <Image
                          source={item.artwork ? { uri: item.artwork } : undefined}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                        />
                        {isCurr && (
                          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.52)', alignItems: 'center', justifyContent: 'center' }]}>
                            <NowPlayingBars playing={playing} size={15} />
                          </View>
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontFamily: isCurr ? FONT_BOLD : FONT_SEMI, fontSize: 13.5, color: isCurr ? '#FFE08A' : '#FFFFFF' }}>
                          {item.title}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12, color: isCurr ? 'rgba(255,224,138,0.78)' : 'rgba(255,255,255,0.62)', marginTop: 1 }}>
                          {item.artist}
                        </Text>
                      </View>
                      {isCurr ? (
                        <Text style={{ fontFamily: FONT_BOLD, fontSize: 10.5, color: '#FFE08A', letterSpacing: 0.6 }}>
                          {playing ? 'PLAYING' : 'PAUSED'}
                        </Text>
                      ) : (
                        <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>
                          {fmtTime(item.duration)}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>

        <PlayerMenuSheet
          song={menuOpen ? current : null}
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          onMore={() => setOptionsOpen(true)}
        />
        <SleepTimerSheet visible={sleepOpen} onClose={() => setSleepOpen(false)} />
        <ShareCardModal song={shareOpen ? current : null} visible={shareOpen} onClose={() => setShareOpen(false)} />
        <OptionsSheet song={optionsOpen ? current : null} onClose={() => setOptionsOpen(false)} width={winW} height={winH} tint={tint} initialSection="playlists" />
        <AudioOutputSheet visible={audioOpen} onClose={() => setAudioOpen(false)} volume={volume} setVolume={setVolume} />
        <ToastHost insidePlayer />
      </View>
    );
  }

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
      {/* drag handle */}
      <View style={[{ position: 'absolute', alignSelf: 'center', width: 42 * S, height: 5 * S, borderRadius: 3 * S, backgroundColor: 'rgba(255,255,255,0.55)' }, A(0.034, 5)]} />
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

      {/* centred "Playing from" playlist/album name */}
      {!queueOpen && (
        <View
          pointerEvents="none"
          style={[
            { position: 'absolute', left: pad + 42 * S, right: pad + 42 * S, height: 36 * S, alignItems: 'center', justifyContent: 'center' },
            A(0.068, 36),
          ]}
        >
          <Text style={{ fontFamily: FONT_MED, fontSize: 9.5 * S, lineHeight: 11.5 * S, letterSpacing: 0.5, color: 'rgba(255,255,255,0.55)' }}>
            Playing from
          </Text>
          <Text numberOfLines={1} testID="player-source" style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * S, lineHeight: 15.5 * S, color: 'rgba(255,255,255,0.92)' }}>
            {sourceLabel}
          </Text>
        </View>
      )}

      {/* top-right three-dots track menu */}
      {!queueOpen && (
        <Pressable
          testID="player-menu"
          hitSlop={10}
          accessibilityLabel="Track options"
          onPress={() => setMenuOpen(true)}
          style={({ pressed }) => [
            {
              position: 'absolute',
              right: pad,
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
            <Circle cx="12" cy="5" r="1.9" fill="#FFFFFF" />
            <Circle cx="12" cy="12" r="1.9" fill="#FFFFFF" />
            <Circle cx="12" cy="19" r="1.9" fill="#FFFFFF" />
          </Svg>
        </Pressable>
      )}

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
          activeLyric={activeLyric}
          onAutoplay={() => setAutoplay(!autoplay)}
          automix={crossfadeSeconds > 0}
          onAutomix={() => setCrossfadeSeconds(crossfadeSeconds > 0 ? 0 : 4)}
          onShuffle={toggleShuffle}
          onRepeat={cycleRepeat}
          onJump={jumpTo}
          onMove={moveQueue}
          onRemoveIndices={removeQueueIndices}
          outputDeviceName={outputDeviceName}
          onMore={() => setOptionsOpen(true)}
          onAddToPlaylist={() => setOptionsOpen(true)}
          onLyrics={openLyrics}
          onToggle={toggle}
          onPrev={prev}
          onNext={next}
          onSeek={seek}
          onClose={() => setQueueOpen(false)}
        />
      ) : (
        <>
          {/* title 49% / artist 52% / heart centred between */}
          <TrackInfo
            title={current.title}
            artist={current.artist}
            song={current}
            scale={S}
            pad={pad}
            titleTop={A(0.49, 26).top}
            artistTop={A(0.52, 26).top}
            heartTop={A(0.505, 36).top}
            onDoubleTapLike={() => setOptionsOpen(true)}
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

          {/* transport y=641 — shuffle · prev · play · next · repeat · sleep timer */}
          <View style={[{ position: 'absolute', left: 0, right: 0 }, A(0.735, 52)]}>
            <Controls
              playing={playing}
              canPrev={queue.length > 1}
              onPrev={prev}
              onToggle={toggle}
              onNext={next}
              scale={S}
              width={W}
              shuffle={shuffle}
              onShuffle={toggleShuffle}
              repeat={repeat}
              onRepeat={cycleRepeat}
              sleepActive={sleepActive}
              onSleep={() => setSleepOpen(true)}
            />
          </View>

          {/* bottom utility row — connected device on the left, share + queue on the right */}
          <View style={[{ position: 'absolute', left: pad, right: pad, height: 42 * S, justifyContent: 'center' }, A(0.9, 42)]}>
            <UtilityBar
              width={W - pad * 2}
              scale={S}
              deviceName={outputDeviceName}
              onDevice={() => setAudioOpen(true)}
              onShare={() => setShareOpen(true)}
              onQueue={() => setQueueSheetOpen(true)}
              onMenu={() => setMenuOpen(true)}
              bright={bright}
            />
          </View>
        </>
      )}

      </View>

      <QueueSheet
        visible={queueSheetOpen}
        onClose={() => setQueueSheetOpen(false)}
        current={current}
        queue={queue}
        index={queueIndex}
        playing={playing}
        from={from}
        outputDeviceName={outputDeviceName}
        onJump={jumpTo}
        onEditQueue={() => {
          setQueueSheetOpen(false);
          setQueueOpen(true);
        }}
      />
      <PlayerMenuSheet
        song={menuOpen ? current : null}
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onMore={() => setOptionsOpen(true)}
      />
      <SleepTimerSheet visible={sleepOpen} onClose={() => setSleepOpen(false)} />
      <ShareCardModal song={shareOpen ? current : null} visible={shareOpen} onClose={() => setShareOpen(false)} />
      <OptionsSheet song={optionsOpen ? current : null} onClose={() => setOptionsOpen(false)} width={W} height={H} tint={tint} initialSection="playlists" />
      <AudioOutputSheet visible={audioOpen} onClose={() => setAudioOpen(false)} volume={volume} setVolume={setVolume} />
      <ToastHost insidePlayer />
    </View>
  );
}
