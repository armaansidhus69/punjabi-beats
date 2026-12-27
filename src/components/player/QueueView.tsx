import { Image } from 'expo-image';
import { useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import type { Song } from '../../api/saavn';
import { FONT, FONT_MED, FONT_SEMI, FONT_BOLD } from '../../theme/fonts';
import { PillBox } from './Pill';
import { ProgressBar, ProgressTimes } from './ProgressBar';
import { Controls } from './Controls';
import { VolumeBar } from './VolumeBar';
import { IconBubble, IconList } from '../OrangeIcons';

/**
 * Queue view — replaces the player's content (cover, title, Best Part) while open.
 * Spec: 393×873 frame, 33px side padding, positions are element centres from the
 * top, converted to % of the live height. Sizes scale with width (W / 393).
 * Playback controls are the player's own components; only the queue order changes.
 */
const BASE_H = 873;
const ROW_H = 61;
const CREAM = '#F5E6C8';

export function QueueView({
  W,
  H,
  S,
  pad,
  current,
  queue,
  index,
  autoplay,
  shuffle,
  repeat,
  playing,
  position,
  duration,
  volume,
  activeLyric,
  onAutoplay,
  automix = false,
  onAutomix,
  onShuffle,
  onRepeat,
  onJump,
  onMove,
  onRemoveIndices,
  onMore,
  onAddToPlaylist,
  onLyrics,
  onToggle,
  onPrev,
  onNext,
  onSeek,
  onVolume,
  outputDeviceName = 'This device',
  onClose,
}: {
  W: number;
  H: number;
  S: number;
  pad: number;
  current: Song;
  queue: Song[];
  index: number;
  autoplay: boolean;
  automix?: boolean;
  onAutomix?: () => void;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  playing: boolean;
  position: number;
  duration: number;
  volume: number;
  activeLyric: string | null;
  onAutoplay: () => void;
  onShuffle: () => void;
  onRepeat: () => void;
  onJump: (i: number) => void;
  onMove: (from: number, to: number) => void;
  onRemoveIndices?: (indices: number[]) => void;
  onMore: () => void;
  onAddToPlaylist: () => void;
  onLyrics: () => void;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolume: (v: number) => void;
  outputDeviceName?: string;
  onClose: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);

  const toggleSelectIdx = (i: number) => {
    setSelectedIndices((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));
  };

  /** centre the element at `y` (base px in the 873 frame) with height `h` (base px) */
  const at = (y: number, h: number) => ({ top: (y / BASE_H) * H - (h * S) / 2 });
  const textW = W - pad * 2;

  return (
    <>
      {/* extra 25% black over the blurred cover → ~35% total overlay */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.25)' }]} />

      {/* now-playing row — cover 59, centre y=113 */}
      <View style={[{ position: 'absolute', left: pad, width: 59 * S, height: 59 * S, borderRadius: 8 * S, overflow: 'hidden', backgroundColor: '#000' }, at(113, 59)]}>
        {current.artwork ? <Image source={{ uri: current.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      </View>
      <View style={[{ position: 'absolute', left: pad + 59 * S + 12 * S, right: pad + 37 * S + 12 * S, height: 46 * S, justifyContent: 'center' }, at(113, 46)]}>
        <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 17 * S, color: '#fff' }}>{current.title}</Text>
        <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 17 * S, color: 'rgba(255,220,190,0.7)', marginTop: 2 * S }}>{current.artist}</Text>
      </View>
      <PillBox radius={18.5 * S} style={[{ position: 'absolute', right: pad, width: 37 * S, height: 37 * S }, at(113, 37)]}>
        <Pressable onPress={onMore} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 16 * S, color: '#fff', marginTop: -3 * S }}>⋯</Text>
        </Pressable>
      </PillBox>

      {/* "Queue" heading + Select batch action — centre y=164 */}
      <View style={[{ position: 'absolute', left: pad, right: pad, height: 28 * S, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, at(164, 28)]}>
        <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * S, color: '#fff' }}>Continue Playing</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * S }}>
          {selectMode && selectedIndices.length > 0 && onRemoveIndices && (
            <Pressable
              testID="queue-remove-selected"
              onPress={() => {
                onRemoveIndices(selectedIndices);
                setSelectedIndices([]);
                setSelectMode(false);
              }}
              style={{ paddingHorizontal: 10 * S, paddingVertical: 4 * S, borderRadius: 999, backgroundColor: 'rgba(255,69,58,0.24)' }}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * S, color: '#FF6961' }}>{`Remove (${selectedIndices.length})`}</Text>
            </Pressable>
          )}
          {onRemoveIndices && (
            <Pressable
              testID="queue-select-toggle"
              onPress={() => {
                setSelectMode((v) => !v);
                setSelectedIndices([]);
              }}
              hitSlop={8}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * S, color: selectMode ? '#FFE08A' : 'rgba(255,255,255,0.72)' }}>
                {selectMode ? 'Done' : 'Select'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* AutoPlay row — centre y=225 */}
      <Pressable
        onPress={onAutoplay}
        style={[{ position: 'absolute', left: pad, right: pad, height: 50 * S, flexDirection: 'row', alignItems: 'center', gap: 14 * S }, at(225, 50)]}
      >
        <Svg width={26 * S} height={26 * S} viewBox="0 0 24 24">
          <Path
            d="M18.2 8.6c-1.6-1.6-3.6-2.6-6.2-2.6-4.4 0-8 3.6-8 8s3.6 8 8 8c3.6 0 6.6-2.4 7.6-5.6M18.2 8.6 14.6 5M18.2 8.6l.4 4.2M18.2 8.6l-4.2.6"
            fill="none"
            stroke={autoplay ? '#FFA850' : 'rgba(255,255,255,0.6)'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 17 * S, color: '#fff' }}>AutoPlay</Text>
          <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 15 * S, color: 'rgba(255,255,255,0.55)', marginTop: 2 * S }}>
            {autoplay ? 'Similar music, selected to play next' : 'Off — queue ends after last track'}
          </Text>
        </View>
        <Pressable hitSlop={10} onPress={onAddToPlaylist}>
          <Svg width={26 * S} height={26 * S} viewBox="0 0 24 24">
            <Path d="M3 6h12M3 12h8M3 18h8M17 14v7M13.5 17.5h7" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </Pressable>
      </Pressable>

      {/* song list — y 265 → 480, bottom 40px fades out */}
      <View style={{ position: 'absolute', left: pad, right: pad, top: (265 / BASE_H) * H, height: ((480 - 265) / BASE_H) * H, overflow: 'hidden' }}>
        <ScrollView scrollEnabled={!dragging} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 * S }}>
          {queue.map((song, i) => (
            <QueueRow
              key={`${song.id}-${i}`}
              song={song}
              i={i}
              n={queue.length}
              isCurrent={i === index}
              selectMode={selectMode}
              selected={selectedIndices.includes(i)}
              onToggleSelect={() => toggleSelectIdx(i)}
              S={S}
              rowH={ROW_H * S}
              onJump={onJump}
              onMove={onMove}
              onDragState={setDragging}
            />
          ))}
        </ScrollView>
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)']}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 40 * S }}
          pointerEvents="none"
        />
      </View>

      {/* lyric line — centre y=519 */}
      <Pressable onPress={onLyrics} style={[{ position: 'absolute', left: pad, right: pad, height: 24 * S, justifyContent: 'center' }, at(519, 24)]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * S }}>
          <Text style={{ fontFamily: FONT, fontSize: 17 * S, color: 'rgba(255,255,255,0.85)' }}>♫</Text>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_MED, fontSize: 17 * S, color: 'rgba(255,255,255,0.75)' }}>
            {activeLyric || `${queue.length} tracks in queue`}
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 18 * S, color: 'rgba(255,255,255,0.5)' }}>›</Text>
        </View>
      </Pressable>

      {/* progress — centre y=548, times y=565 */}
      <View style={[{ position: 'absolute', left: pad, right: pad, height: 30 * S, justifyContent: 'center' }, at(548, 30)]}>
        <ProgressBar position={position} duration={duration} onSeek={onSeek} scale={S} />
      </View>
      <View style={[{ position: 'absolute', left: pad, right: pad, height: 16 * S }, at(565, 16)]}>
        <ProgressTimes position={position} duration={duration} scale={S} />
      </View>

      {/* transport — centre y=642 */}
      <View style={[{ position: 'absolute', left: 0, right: 0, height: 52 * S }, at(642, 52)]}>
        <Controls playing={playing} canPrev={queue.length > 1} onPrev={onPrev} onToggle={onToggle} onNext={onNext} scale={S} width={W} />
      </View>

      {/* volume — centre y=722 */}
      <View style={[{ position: 'absolute', left: 0, right: 0, height: 26 * S }, at(722, 26)]}>
        <VolumeBar volume={volume} onVolume={onVolume} scale={S} />
      </View>

      {/* bottom row — centre y=770: lyrics · shuffle/repeat/autoplay pill · queue (active) */}
      <View style={[{ position: 'absolute', left: pad, right: pad, height: 48 * S, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, at(770, 48)]}>
        <Pressable hitSlop={10} onPress={onLyrics} style={{ width: 30 * S, height: 30 * S, alignItems: 'center', justifyContent: 'center' }}>
          <IconBubble color="#fff" scale={S} />
        </Pressable>
        <View style={{ width: 236 * S, height: 48 * S, borderRadius: 24 * S, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', flexDirection: 'row' }}>
          <Pressable onPress={onShuffle} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: shuffle ? 'rgba(255,255,255,0.22)' : 'transparent' }}>
            <Svg width={20 * S} height={20 * S} viewBox="0 0 24 24" style={{ opacity: shuffle ? 1 : 0.4 }}>
              <Path d="M3 7h3c4 0 5 10 9 10h2M3 17h3c1.5 0 2.6-1.6 3.4-3.6M14 7h4M16 5l2 2-2 2M16 15l2 2-2 2" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
          <Pressable onPress={onRepeat} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: repeat !== 'off' ? 'rgba(255,255,255,0.22)' : 'transparent' }}>
            <Svg width={20 * S} height={20 * S} viewBox="0 0 24 24" style={{ opacity: repeat !== 'off' ? 1 : 0.4 }}>
              <Path d="M4 11V9a3 3 0 0 1 3-3h10l-3-3M20 13v2a3 3 0 0 1-3 3H7l3 3" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            {repeat === 'one' && (
              <Text style={{ position: 'absolute', top: 6 * S, right: 12 * S, fontFamily: FONT_BOLD, fontSize: 10 * S, color: '#fff' }}>1</Text>
            )}
          </Pressable>
          <Pressable onPress={onAutoplay} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: autoplay ? 'rgba(255,255,255,0.22)' : 'transparent' }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * S, color: '#fff', marginTop: -2 * S, opacity: autoplay ? 1 : 0.4 }}>∞</Text>
          </Pressable>
          {onAutomix && (
            <Pressable testID="queue-automix-pill" onPress={onAutomix} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: automix ? 'rgba(255,255,255,0.22)' : 'transparent' }}>
              <Svg width={20 * S} height={20 * S} viewBox="0 0 24 24" style={{ opacity: automix ? 1 : 0.45 }}>
                <Circle cx={9} cy={12} r={5} stroke="#fff" strokeWidth={1.8} fill="none" />
                <Circle cx={15} cy={12} r={5} stroke="#fff" strokeWidth={1.8} fill="none" />
              </Svg>
            </Pressable>
          )}
        </View>
        <Pressable hitSlop={10} onPress={onClose} style={{ width: 38 * S, height: 38 * S, borderRadius: 8 * S, backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center' }}>
          <IconList color="#1A1A1A" scale={S * 0.9} />
        </Pressable>
      </View>

      {/* device — centre y=821 */}
      <Text numberOfLines={1} style={[{ position: 'absolute', left: pad, right: pad, textAlign: 'center', fontFamily: FONT_MED, fontSize: 12 * S, color: 'rgba(255,255,255,0.58)' }, at(821, 15)]}>
        {outputDeviceName}
      </Text>
    </>
  );
}

/** One queue row — 48 artwork, title 17 / artist 15 (one line each), drag handle on the right. */
function QueueRow({
  song,
  i,
  n,
  isCurrent,
  selectMode,
  selected,
  onToggleSelect,
  S,
  rowH,
  onJump,
  onMove,
  onDragState,
}: {
  song: Song;
  i: number;
  n: number;
  isCurrent: boolean;
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  S: number;
  rowH: number;
  onJump: (i: number) => void;
  onMove: (from: number, to: number) => void;
  onDragState: (d: boolean) => void;
}) {
  const [dy, setDy] = useState(0);
  const [active, setActive] = useState(false);

  const handle = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      setActive(true);
      onDragState(true);
      setDy(0);
    },
    onPanResponderMove: (_, g) => setDy(g.dy),
    onPanResponderRelease: (_, g) => finish(g.dy),
    onPanResponderTerminate: (_, g) => finish(g.dy),
  }).panHandlers;

  function finish(total: number) {
    const target = Math.max(0, Math.min(n - 1, i + Math.round(total / rowH)));
    setActive(false);
    setDy(0);
    onDragState(false);
    if (target !== i) onMove(i, target);
  }

  return (
    <View style={{ height: rowH, zIndex: active ? 5 : 0, transform: [{ translateY: active ? dy : 0 }] }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 * S }}>
        <Pressable
          onPress={() => (selectMode && !isCurrent ? onToggleSelect() : onJump(i))}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 * S }}
        >
          {selectMode && !isCurrent && (
            <View
              style={{
                width: 20 * S,
                height: 20 * S,
                borderRadius: 10 * S,
                borderWidth: 1.8,
                borderColor: selected ? '#FFE08A' : 'rgba(255,255,255,0.45)',
                backgroundColor: selected ? '#FFE08A' : 'transparent',
              }}
            />
          )}
          <View style={{ width: 48 * S, height: 48 * S, borderRadius: 7 * S, overflow: 'hidden', backgroundColor: '#000' }}>
            {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </View>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 17 * S, color: isCurrent ? '#FFC46A' : '#fff' }}>{song.title}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 15 * S, color: 'rgba(255,255,255,0.55)', marginTop: 2 * S }}>{song.artist}</Text>
          </View>
        </Pressable>
        <View {...handle} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ width: 28 * S, height: 40 * S, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={18 * S} height={14 * S} viewBox="0 0 18 14">
            <Line x1={0} y1={2} x2={18} y2={2} stroke="rgba(255,255,255,0.6)" strokeWidth={2} strokeLinecap="round" />
            <Line x1={0} y1={7} x2={18} y2={7} stroke="rgba(255,255,255,0.6)" strokeWidth={2} strokeLinecap="round" />
            <Line x1={0} y1={12} x2={18} y2={12} stroke="rgba(255,255,255,0.6)" strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </View>
      </View>
    </View>
  );
}
