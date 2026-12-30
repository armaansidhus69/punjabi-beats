import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useListeningHistory, type PlayEvent } from '../src/store/listeningHistory';
import {
  computeReplayHubStats,
  formatRelativePlayTime,
  formatReplayDuration,
  getReplayHeadlineParts,
  type ReplayPeriod,
  type TopSongStat,
} from '../src/store/listeningStatsLogic';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';
import { ACCENT_RED, BITCHORD_DARK_COLORS, BITCHORD_LIGHT_COLORS } from '../src/theme/bitchordTheme';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';

const PERIODS: { id: ReplayPeriod; label: string }[] = [
  { id: 'weekly', label: 'This week' },
  { id: 'monthly', label: 'This month' },
  { id: 'yearly', label: 'This year' },
  { id: 'lifetime', label: 'All time' },
];

const DEFAULT_TOP_SONGS_LIMIT = 100;

export default function ReplayScreen() {
  const events = useListeningHistory((s) => s.events);
  const clearHistory = useListeningHistory((s) => s.clearHistory);
  const playSong = usePlayer((s) => s.playSong);
  const themeMode = useUi((s) => s.themeMode);
  const period = useUi((s) => s.replayPeriod);
  const setPeriod = useUi((s) => s.setReplayPeriod);
  const setReplayScrollOffset = useUi((s) => s.setReplayScrollOffset);
  const systemScheme = useColorScheme();
  const isLight = themeMode === 'light' || (themeMode === 'system' && systemScheme === 'light');
  const palette = isLight ? BITCHORD_LIGHT_COLORS : BITCHORD_DARK_COLORS;

  const k = useScale();
  const bottomPad = useBottomInsetPadding();
  const listRef = useRef<FlatList<TopSongStat>>(null);
  const didRestoreRef = useRef(false);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const [trackWidth, setTrackWidth] = useState(0);
  const [showEdgeFade, setShowEdgeFade] = useState(false);
  const [segmentContentWidth, setSegmentContentWidth] = useState(0);
  const activeIdx = Math.max(0, PERIODS.findIndex((p) => p.id === period));
  const indicatorX = useRef(new Animated.Value(0)).current;
  const pillWidth = trackWidth > 0 ? Math.max(84 * k, (trackWidth - 8 * k) / PERIODS.length) : 0;

  useEffect(() => {
    if (pillWidth <= 0) return;
    Animated.spring(indicatorX, {
      toValue: activeIdx * pillWidth,
      useNativeDriver: true,
      damping: 20,
      stiffness: 220,
      mass: 0.8,
    }).start();
  }, [activeIdx, pillWidth, indicatorX]);

  useEffect(() => {
    const saved = useUi.getState().replayScrollOffsets[period] ?? 0;
    const handle = requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: saved, animated: false });
      didRestoreRef.current = true;
    });
    return () => cancelAnimationFrame(handle);
  }, [period]);

  const stats = useMemo(
    () => computeReplayHubStats(events, period, Date.now(), DEFAULT_TOP_SONGS_LIMIT),
    [events, period],
  );
  const headline = getReplayHeadlineParts(period);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!didRestoreRef.current) return;
      setReplayScrollOffset(period, e.nativeEvent.contentOffset.y);
    },
    [period, setReplayScrollOffset],
  );

  const handleClearHistory = useCallback(() => {
    Alert.alert(
      'Clear listening history?',
      'Your Replay stats and listening history will be removed and cannot be recovered. Downloaded files are not affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            clearHistory();
            setReplayScrollOffset(period, 0);
            listRef.current?.scrollToOffset({ offset: 0, animated: false });
          },
        },
      ],
    );
  }, [clearHistory, period, setReplayScrollOffset]);

  const handlePlayTopSong = useCallback(
    (item: TopSongStat) => {
      playSong(
        {
          id: item.songId,
          title: item.title,
          artist: item.artist,
          album: 'Replay',
          duration: Math.round(item.totalSec / Math.max(1, item.plays)),
          artwork: item.artwork || '',
          streamUrl: '',
        },
        undefined,
        'Replay',
      );
    },
    [playSong],
  );

  const handlePlayRecent = useCallback(
    (item: PlayEvent) => {
      playSong(
        {
          id: item.songId,
          title: item.title,
          artist: item.artist,
          album: item.album || 'Replay',
          duration: item.songDurationSec || Math.max(30, item.playedSec),
          artwork: item.artwork || '',
          streamUrl: '',
        },
        undefined,
        'Replay',
      );
    },
    [playSong],
  );

  const cardBg = palette.surfaceVariant;
  const subtleBorder = palette.outline;
  const mutedText = palette.onSurfaceVariant;
  const glassActiveBg = isLight ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.18)';
  const edgeFadeBg = palette.background;

  const emptyHeadline =
    period === 'weekly' ? 'Not enough listening this week' : 'Not enough listening yet';

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  }, []);

  const renderTopSong = useCallback(
    ({ item, index }: { item: TopSongStat; index: number }) => {
      const rowKey = `song:${item.songId}`;
      const isFocused = focusedKey === rowKey;
      const isFirst = index === 0;
      const isLast = index === stats.topSongs.length - 1;
      return (
        <View
          style={{
            marginHorizontal: 20 * k,
            backgroundColor: cardBg,
            borderTopLeftRadius: isFirst ? 20 * k : 0,
            borderTopRightRadius: isFirst ? 20 * k : 0,
            borderBottomLeftRadius: isLast ? 20 * k : 0,
            borderBottomRightRadius: isLast ? 20 * k : 0,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderTopWidth: isFirst ? 1 : 0,
            borderBottomWidth: isLast ? 1 : 0,
            borderColor: subtleBorder,
            overflow: 'hidden',
          }}
        >
          {index > 0 && (
            <View
              style={{
                height: StyleSheet.hairlineWidth,
                backgroundColor: subtleBorder,
                marginLeft: 56 * k,
              }}
            />
          )}
          <Pressable
            testID={`replay-song-${item.songId}`}
            onFocus={() => setFocusedKey(rowKey)}
            onBlur={() => setFocusedKey((cur) => (cur === rowKey ? null : cur))}
            onPress={() => handlePlayTopSong(item)}
            style={({ pressed }) => [
              s.chartRow,
              { paddingHorizontal: 14 * k, paddingVertical: 11 * k, gap: 12 * k },
              isFocused && { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)' },
              pressed && { opacity: 0.72 },
            ]}
          >
            <Text
              style={{
                fontFamily: FONT_BOLD,
                fontSize: 14 * k,
                color: index < 3 ? ACCENT_RED : mutedText,
                width: 24 * k,
                textAlign: 'center',
              }}
            >
              {index + 1}
            </Text>
            <View
              style={{
                width: 48 * k,
                height: 48 * k,
                borderRadius: 10 * k,
                overflow: 'hidden',
                backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
              }}
            >
              {item.artwork ? (
                <Image
                  source={{ uri: item.artwork }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: palette.onSurface }}
              >
                {item.title}
              </Text>
              <Text
                numberOfLines={1}
                style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: mutedText, marginTop: 2 * k }}
              >
                {item.artist}
              </Text>
            </View>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: mutedText }}>
              {`${item.plays} ${item.plays === 1 ? 'play' : 'plays'}`}
            </Text>
          </Pressable>
        </View>
      );
    },
    [cardBg, focusedKey, handlePlayTopSong, isLight, k, mutedText, palette.onSurface, stats.topSongs.length, subtleBorder],
  );

  const listHeader = (
    <View style={{ paddingTop: 12 * k }}>
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20 * k,
          marginBottom: 14 * k,
        }}
      >
        <Pressable
          hitSlop={10}
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
          style={({ pressed }) => [
            s.circleBtn,
            {
              width: 40 * k,
              height: 40 * k,
              borderRadius: 20 * k,
              backgroundColor: cardBg,
              borderColor: subtleBorder,
            },
            pressed && { opacity: 0.72 },
          ]}
        >
          <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
            <Path
              d="M15 18l-6-6 6-6"
              stroke={palette.onSurface}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Pressable>

        {/* Disabled share stub until Replay stories/poster export ships */}
        <Pressable
          testID="replay-share-stub"
          disabled
          accessibilityLabel="Share Replay (coming soon)"
          accessibilityState={{ disabled: true }}
          style={[
            s.circleBtn,
            {
              width: 40 * k,
              height: 40 * k,
              borderRadius: 20 * k,
              backgroundColor: cardBg,
              borderColor: subtleBorder,
              opacity: 0.38,
            },
          ]}
        >
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path
              d="M12 3v12m0-12l-4 4m4-4l4 4M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6"
              stroke={palette.onSurface}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Pressable>
      </View>

      <Text
        style={{
          fontFamily: FONT_BOLD,
          fontSize: 36 * k,
          letterSpacing: -0.6,
          color: palette.onBackground,
          paddingHorizontal: 20 * k,
          marginBottom: 16 * k,
        }}
      >
        Replay
      </Text>

      {/* Period segmented control — plain track, only selected segment in glass/fill */}
      <View
        onLayout={onTrackLayout}
        style={{
          marginHorizontal: 20 * k,
          marginBottom: 22 * k,
          borderRadius: 999,
          backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          borderColor: subtleBorder,
          overflow: 'hidden',
        }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          bounces={false}
          onContentSizeChange={(w) => {
            setSegmentContentWidth(w);
            setShowEdgeFade(trackWidth > 0 && w > trackWidth + 1);
          }}
          contentContainerStyle={{
            minWidth: trackWidth > 0 ? trackWidth : undefined,
            padding: 4 * k,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {pillWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 4 * k,
                top: 4 * k,
                bottom: 4 * k,
                width: pillWidth,
                borderRadius: 999,
                backgroundColor: glassActiveBg,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.28)',
                transform: [{ translateX: indicatorX }],
              }}
            />
          )}
          {PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <Pressable
                key={p.id}
                testID={`replay-period-${p.id}`}
                onFocus={() => setFocusedKey(`period:${p.id}`)}
                onBlur={() => setFocusedKey((cur) => (cur === `period:${p.id}` ? null : cur))}
                onPress={() => setPeriod(p.id)}
                style={{
                  width: pillWidth > 0 ? pillWidth : undefined,
                  flex: pillWidth > 0 ? undefined : 1,
                  paddingVertical: 9 * k,
                  paddingHorizontal: 8 * k,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: active ? FONT_BOLD : FONT_SEMI,
                    fontSize: 12.5 * k,
                    color: active ? palette.onSurface : mutedText,
                  }}
                >
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {(showEdgeFade || (trackWidth > 0 && segmentContentWidth > trackWidth + 1)) && (
          <>
            <LinearGradient
              pointerEvents="none"
              colors={[edgeFadeBg, 'transparent']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 18 * k }}
            />
            <LinearGradient
              pointerEvents="none"
              colors={['transparent', edgeFadeBg]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 18 * k }}
            />
          </>
        )}
      </View>

      {stats.totalPlays === 0 ? (
        <View
          testID="replay-empty-state"
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 32 * k,
            paddingVertical: 64 * k,
          }}
        >
          <View
            style={{
              width: 72 * k,
              height: 72 * k,
              borderRadius: 20 * k,
              backgroundColor: cardBg,
              borderWidth: 1,
              borderColor: subtleBorder,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 18 * k,
            }}
          >
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 24 * k, color: ACCENT_RED }}>PB</Text>
          </View>
          <Text
            style={{
              fontFamily: FONT_BOLD,
              fontSize: 20 * k,
              color: palette.onBackground,
              textAlign: 'center',
            }}
          >
            {emptyHeadline}
          </Text>
          <Text
            style={{
              fontFamily: FONT,
              fontSize: 14 * k,
              color: mutedText,
              textAlign: 'center',
              marginTop: 6 * k,
            }}
          >
            Play something and come back.
          </Text>
        </View>
      ) : (
        <>
          {/* Summary block */}
          <View style={{ paddingHorizontal: 20 * k, marginBottom: 26 * k }}>
            <Text
              style={{
                fontFamily: FONT_MED,
                fontSize: 26 * k,
                lineHeight: 32 * k,
                letterSpacing: -0.4,
                color: palette.onBackground,
                marginBottom: 16 * k,
              }}
            >
              {headline.prefix}
              <Text style={{ fontFamily: FONT_BOLD }}>{headline.boldWord}</Text>
              {headline.suffix}
            </Text>

            <View style={{ flexDirection: 'row', gap: 10 * k }}>
              <View
                style={[
                  s.statTile,
                  { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 16 * k, padding: 14 * k },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onSurface }}
                >
                  {formatReplayDuration(stats.totalListeningSec)}
                </Text>
                <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: mutedText, marginTop: 4 * k }}>
                  Listening time
                </Text>
              </View>

              <View
                style={[
                  s.statTile,
                  { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 16 * k, padding: 14 * k },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onSurface }}
                >
                  {`${stats.totalPlays}`}
                </Text>
                <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: mutedText, marginTop: 4 * k }}>
                  {stats.totalPlays === 1 ? 'Track played' : 'Tracks played'}
                </Text>
              </View>

              <View
                style={[
                  s.statTile,
                  { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 16 * k, padding: 14 * k },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onSurface }}
                >
                  {`${stats.uniqueTracks}`}
                </Text>
                <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: mutedText, marginTop: 4 * k }}>
                  {stats.uniqueTracks === 1 ? 'Unique track' : 'Unique tracks'}
                </Text>
              </View>
            </View>
          </View>

          {/* Top songs header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 20 * k,
              marginBottom: 10 * k,
            }}
          >
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onBackground }}>
              Top songs
            </Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: mutedText }}>
              {`${stats.topSongs.length} ${stats.topSongs.length === 1 ? 'track' : 'tracks'}`}
            </Text>
          </View>
        </>
      )}
    </View>
  );

  const listFooter = (
    <View style={{ paddingHorizontal: 20 * k, paddingTop: stats.totalPlays > 0 ? 28 * k : 8 * k }}>
      {stats.totalPlays > 0 && stats.topArtists.length > 0 && (
        <View style={{ marginBottom: 26 * k }}>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onBackground, marginBottom: 10 * k }}>
            Top artists
          </Text>
          <View style={[s.card, { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 20 * k }]}>
            {stats.topArtists.slice(0, 5).map((artist, idx) => {
              const rowKey = `artist:${artist.name}`;
              const isFocused = focusedKey === rowKey;
              return (
                <View key={artist.name}>
                  {idx > 0 && (
                    <View
                      style={{
                        height: StyleSheet.hairlineWidth,
                        backgroundColor: subtleBorder,
                        marginLeft: 56 * k,
                      }}
                    />
                  )}
                  <Pressable
                    testID={`replay-artist-${idx}`}
                    onFocus={() => setFocusedKey(rowKey)}
                    onBlur={() => setFocusedKey((cur) => (cur === rowKey ? null : cur))}
                    onPress={() => router.push({ pathname: '/artist', params: { name: artist.name } })}
                    style={({ pressed }) => [
                      s.chartRow,
                      { paddingHorizontal: 14 * k, paddingVertical: 11 * k, gap: 12 * k },
                      isFocused && { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)' },
                      pressed && { opacity: 0.72 },
                    ]}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_BOLD,
                        fontSize: 14 * k,
                        color: idx < 3 ? ACCENT_RED : mutedText,
                        width: 24 * k,
                        textAlign: 'center',
                      }}
                    >
                      {idx + 1}
                    </Text>
                    <View
                      style={{
                        width: 44 * k,
                        height: 44 * k,
                        borderRadius: 22 * k,
                        overflow: 'hidden',
                        backgroundColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.10)',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {artist.artwork ? (
                        <Image source={{ uri: artist.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : (
                        <Text style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: palette.onSurface }}>
                          {artist.name.slice(0, 1).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, fontFamily: FONT_SEMI, fontSize: 15 * k, color: palette.onSurface }}
                    >
                      {artist.name}
                    </Text>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: mutedText }}>
                      {`${artist.plays} ${artist.plays === 1 ? 'play' : 'plays'}`}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {stats.totalPlays > 0 && stats.topAlbums.length > 0 && (
        <View style={{ marginBottom: 26 * k }}>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onBackground, marginBottom: 10 * k }}>
            Top albums
          </Text>
          <View style={[s.card, { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 20 * k }]}>
            {stats.topAlbums.slice(0, 5).map((album, idx) => {
              const rowKey = `album:${album.album}`;
              const isFocused = focusedKey === rowKey;
              return (
                <View key={`${album.album}-${idx}`}>
                  {idx > 0 && (
                    <View
                      style={{
                        height: StyleSheet.hairlineWidth,
                        backgroundColor: subtleBorder,
                        marginLeft: 56 * k,
                      }}
                    />
                  )}
                  <Pressable
                    testID={`replay-album-${idx}`}
                    onFocus={() => setFocusedKey(rowKey)}
                    onBlur={() => setFocusedKey((cur) => (cur === rowKey ? null : cur))}
                    style={[
                      s.chartRow,
                      { paddingHorizontal: 14 * k, paddingVertical: 11 * k, gap: 12 * k },
                      isFocused && { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)' },
                    ]}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_BOLD,
                        fontSize: 14 * k,
                        color: idx < 3 ? ACCENT_RED : mutedText,
                        width: 24 * k,
                        textAlign: 'center',
                      }}
                    >
                      {idx + 1}
                    </Text>
                    <View
                      style={{
                        width: 48 * k,
                        height: 48 * k,
                        borderRadius: 10 * k,
                        overflow: 'hidden',
                        backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                      }}
                    >
                      {album.artwork ? (
                        <Image source={{ uri: album.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: palette.onSurface }}
                      >
                        {album.album}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: mutedText, marginTop: 2 * k }}
                      >
                        {album.artist}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: mutedText }}>
                      {`${album.plays} ${album.plays === 1 ? 'play' : 'plays'}`}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {stats.totalPlays > 0 && stats.recentPlays.length > 0 && (
        <View style={{ marginBottom: 28 * k }}>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: palette.onBackground, marginBottom: 10 * k }}>
            Recent plays
          </Text>
          <View style={[s.card, { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 20 * k }]}>
            {stats.recentPlays.map((item, idx) => {
              const rowKey = `recent:${item.id}`;
              const isFocused = focusedKey === rowKey;
              return (
                <View key={item.id}>
                  {idx > 0 && (
                    <View
                      style={{
                        height: StyleSheet.hairlineWidth,
                        backgroundColor: subtleBorder,
                        marginLeft: 74 * k,
                      }}
                    />
                  )}
                  <Pressable
                    testID={`replay-recent-${item.id}`}
                    onFocus={() => setFocusedKey(rowKey)}
                    onBlur={() => setFocusedKey((cur) => (cur === rowKey ? null : cur))}
                    onPress={() => handlePlayRecent(item)}
                    style={({ pressed }) => [
                      s.chartRow,
                      { paddingHorizontal: 14 * k, paddingVertical: 11 * k, gap: 12 * k },
                      isFocused && { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)' },
                      pressed && { opacity: 0.72 },
                    ]}
                  >
                    <View
                      style={{
                        width: 48 * k,
                        height: 48 * k,
                        borderRadius: 10 * k,
                        overflow: 'hidden',
                        backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                      }}
                    >
                      {item.artwork ? (
                        <Image source={{ uri: item.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: palette.onSurface }}
                      >
                        {item.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: mutedText, marginTop: 2 * k }}
                      >
                        {item.artist}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: mutedText }}>
                      {formatRelativePlayTime(item.playedAt)}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {events.length > 0 && (
        <View style={{ marginTop: 8 * k, marginBottom: 12 * k }}>
          <View style={[s.card, { backgroundColor: cardBg, borderColor: subtleBorder, borderRadius: 20 * k }]}>
            <Pressable
              testID="replay-clear-history"
              onPress={handleClearHistory}
              onFocus={() => setFocusedKey('clear-history')}
              onBlur={() => setFocusedKey((cur) => (cur === 'clear-history' ? null : cur))}
              style={({ pressed }) => [
                s.chartRow,
                { paddingHorizontal: 16 * k, paddingVertical: 15 * k, justifyContent: 'center' },
                focusedKey === 'clear-history' && { backgroundColor: 'rgba(255,69,58,0.12)' },
                pressed && { opacity: 0.72 },
              ]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FF453A' }}>
                Clear History
              </Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <FlatList
        ref={listRef}
        data={stats.totalPlays > 0 ? stats.topSongs : []}
        keyExtractor={(item) => item.songId}
        renderItem={renderTopSong}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        initialNumToRender={12}
        windowSize={5}
        removeClippedSubviews
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  circleBtn: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statTile: {
    flex: 1,
    borderWidth: 1,
  },
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
