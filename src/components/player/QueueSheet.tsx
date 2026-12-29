import { useMemo } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import type { Song } from '../../api/saavn';
import { fmtTime } from '../../theme/tokens';
import { UI } from '../../theme/glass';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../../theme/fonts';
import { useScale } from '../../theme/layout';
import { NowPlayingBars } from '../NowPlayingBars';

const ROW_H = 60;

/**
 * Queue bottom sheet — opens from the queue icon in the player's bottom utility row.
 * Shows the Queue heading, the playlist/device the music is coming from, the current
 * track, and the upcoming songs (tap any upcoming row to jump to it).
 */
export function QueueSheet({
  visible,
  onClose,
  current,
  queue,
  index,
  playing,
  from,
  outputDeviceName,
  onJump,
  onEditQueue,
}: {
  visible: boolean;
  onClose: () => void;
  current: Song;
  queue: Song[];
  index: number;
  playing: boolean;
  from: string;
  outputDeviceName: string;
  onJump: (index: number) => void;
  onEditQueue?: () => void;
}) {
  const k = useScale();
  const { height: winH } = useWindowDimensions();
  const sheetH = Math.min(winH * 0.78, 660);

  const upcoming = useMemo(
    () =>
      queue
        .map((song, i) => ({ song, i }))
        .filter((x) => x.i > index && x.i !== index),
    [queue, index],
  );

  const playlistLabel = from?.trim() || current.album?.trim() || 'Punjabi Beats';
  const rowH = ROW_H * k;

  const renderRow = ({ item }: { item: { song: Song; i: number } }) => {
    const active = item.i === index;
    return (
      <Pressable
        testID={`queue-row-${item.i}`}
        onPress={() => onJump(item.i)}
        style={({ pressed }) => [
          s.row,
          { height: rowH, gap: 12 * k, paddingHorizontal: 4 * k },
          active && { backgroundColor: 'rgba(255,196,106,0.12)', borderRadius: 12 * k },
          pressed && { opacity: 0.75 },
        ]}
      >
        <View style={{ width: 44 * k, height: 44 * k, borderRadius: 8 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
          {item.song.artwork ? (
            <Image source={{ uri: item.song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : null}
          {active ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.52)', alignItems: 'center', justifyContent: 'center' }]}>
              <NowPlayingBars playing={playing} size={16 * k} />
            </View>
          ) : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: active ? FONT_BOLD : FONT_SEMI, fontSize: 14.5 * k, color: active ? '#FFE08A' : '#FFFFFF' }}>
            {item.song.title}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: active ? 'rgba(255,224,138,0.78)' : UI.muted, marginTop: 2 * k }}>
            {item.song.artist}
          </Text>
        </View>
        {active ? (
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 10 * k, letterSpacing: 0.6, color: '#FFE08A' }}>
            {playing ? 'PLAYING' : 'PAUSED'}
          </Text>
        ) : (
          <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.5)' }}>
            {fmtTime(item.song.duration)}
          </Text>
        )}
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} testID="queue-sheet-backdrop">
        <Pressable
          onPress={() => {}}
          testID="queue-sheet"
          style={[s.sheet, { height: sheetH, paddingTop: 10, paddingHorizontal: 16 * k }]}
        >
          <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(16,16,20,0.95)' }]} />

          <View style={s.handle} />

          {/* Header: Queue + Edit + Close */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 * k }}>
            <Text style={[s.title, { fontSize: 25 * k }]}>Queue</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
              {onEditQueue ? (
                <Pressable
                  testID="queue-sheet-edit"
                  accessibilityRole="button"
                  accessibilityLabel="Edit queue"
                  onPress={onEditQueue}
                  hitSlop={6}
                  style={({ pressed }) => [s.editPill, { paddingHorizontal: 12 * k, paddingVertical: 6 * k, borderRadius: 999 }, pressed && { opacity: 0.7 }]}
                >
                  <Text style={[s.editText, { fontSize: 12 * k }]}>Edit</Text>
                </Pressable>
              ) : null}
              <Pressable
                testID="queue-sheet-close"
                accessibilityRole="button"
                accessibilityLabel="Close queue"
                onPress={onClose}
                hitSlop={8}
                style={({ pressed }) => [s.closeBtn, { width: 32 * k, height: 32 * k, borderRadius: 16 * k }, pressed && { opacity: 0.7 }]}
              >
                <Svg width={15 * k} height={15 * k} viewBox="0 0 24 24">
                  <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" fill="none" />
                </Svg>
              </Pressable>
            </View>
          </View>

          {/* Playing from playlist / device */}
          <Text numberOfLines={1} testID="queue-sheet-source" style={[s.source, { fontSize: 12.5 * k, marginTop: 4 * k, marginBottom: 10 * k, paddingHorizontal: 4 * k }]}>
            Playing from {playlistLabel} · {outputDeviceName}
          </Text>

          <FlatList
            data={upcoming}
            keyExtractor={(item) => `${item.song.id}:${item.i}`}
            renderItem={renderRow}
            getItemLayout={(_, i) => ({ length: rowH, offset: rowH * i, index: i })}
            initialNumToRender={12}
            maxToRenderPerBatch={14}
            windowSize={7}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 * k }}
            ListHeaderComponent={
              <View>
                {/* Now playing */}
                <Text style={[s.section, { fontSize: 11 * k, marginTop: 2 * k, marginBottom: 4 * k }]}>NOW PLAYING</Text>
                <View style={[s.row, { height: rowH, gap: 12 * k, paddingHorizontal: 4 * k, backgroundColor: 'rgba(255,196,106,0.12)', borderRadius: 12 * k }]}>
                  <View style={{ width: 44 * k, height: 44 * k, borderRadius: 8 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    {current.artwork ? (
                      <Image source={{ uri: current.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    ) : null}
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.52)', alignItems: 'center', justifyContent: 'center' }]}>
                      <NowPlayingBars playing={playing} size={16 * k} />
                    </View>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 14.5 * k, color: '#FFE08A' }}>
                      {current.title}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,224,138,0.78)', marginTop: 2 * k }}>
                      {current.artist}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 10 * k, letterSpacing: 0.6, color: '#FFE08A' }}>
                    {playing ? 'PLAYING' : 'PAUSED'}
                  </Text>
                </View>

                <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 10 * k }} />
                <Text style={[s.section, { fontSize: 11 * k, marginBottom: 4 * k }]}>NEXT UP</Text>
              </View>
            }
            ListEmptyComponent={
              <View style={{ paddingVertical: 28 * k, alignItems: 'center', paddingHorizontal: 20 * k }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: 'rgba(255,255,255,0.82)' }}>
                  Nothing up next
                </Text>
                <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: UI.muted, textAlign: 'center', marginTop: 4 * k }}>
                  Use any song’s ⋮ menu to add songs to the queue.
                </Text>
              </View>
            }
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.58)', justifyContent: 'flex-end' },
  sheet: {
    overflow: 'hidden',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: UI.border,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.45)',
    marginBottom: 12,
  },
  title: { fontFamily: FONT_BOLD, color: '#FFFFFF' },
  editPill: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  editText: { fontFamily: FONT_SEMI, color: '#FFFFFF' },
  closeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  source: { fontFamily: FONT_MED, color: UI.muted },
  section: { fontFamily: FONT_SEMI, color: 'rgba(255,255,255,0.52)', letterSpacing: 0.9 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
