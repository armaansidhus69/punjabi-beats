import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  ClipPath,
  Defs,
  Image as SvgImage,
  LinearGradient as SvgGrad,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import type { ReplayHubStats } from '../store/listeningStatsLogic';
import { useUi } from '../store/ui';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { fetchImageAsDataUri, shareOrSavePngBase64, shareOrSaveReplayHubRecap } from '../utils/recapImageExport';

const SLIDE_GRADIENTS: readonly [string, string, string][] = [
  ['#4A182B', '#7B1E47', '#3B0D22'],
  ['#2F4F0F', '#4E7A14', '#1E3107'],
  ['#1A3D2E', '#214A37', '#0F1B15'],
  ['#244915', '#346619', '#122409'],
  ['#4A2E0B', '#7A4C10', '#291804'],
  ['#15324B', '#1D4D73', '#0B1A28'],
  ['#3A1242', '#62196E', '#1F0824'],
];

export function ReplayStoryModal({
  visible,
  stats,
  onClose,
}: {
  visible: boolean;
  stats: ReplayHubStats;
  onClose: () => void;
}) {
  const [slide, setSlide] = useState(0);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [coverDataUris, setCoverDataUris] = useState<(string | null)[]>([]);
  const exportSvgRef = useRef<Svg | null>(null);
  const insets = useSafeAreaInsets();
  const totalSlides = 7;

  const covers = stats.topSongs.map((s) => s.artwork).filter((u): u is string => Boolean(u));
  const topArtist = stats.topArtists[0];
  const topSong = stats.topSongs[0];
  const topAlbum = stats.topAlbums[0];

  useEffect(() => {
    if (!shareSheetOpen) return;
    let alive = true;
    const urls = [covers[0], covers[1], covers[2]];
    Promise.all(urls.map((u) => fetchImageAsDataUri(u)))
      .then((res) => {
        if (alive) setCoverDataUris(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [shareSheetOpen, covers[0], covers[1], covers[2]]);

  if (!visible) return null;

  const grad = SLIDE_GRADIENTS[slide % SLIDE_GRADIENTS.length];

  const captureSvgPng = (): Promise<string | null> =>
    new Promise((resolve) => {
      const node = exportSvgRef.current as (Svg & { toDataURL?: (cb: (b64: string) => void) => void }) | null;
      if (!node || typeof node.toDataURL !== 'function') {
        resolve(null);
        return;
      }
      try {
        node.toDataURL((b64: string) => resolve(b64 || null));
      } catch {
        resolve(null);
      }
    });

  const handleShareAction = async (mode: 'save' | 'share') => {
    if (sharing) return;
    setSharing(true);
    try {
      const summary = `My Punjabi Beats Replay (${stats.periodLabel}): ${stats.totalMinutes} minutes across ${stats.totalPlays} plays`;
      const pngBase64 = await captureSvgPng();
      const outcome = pngBase64
        ? await shareOrSavePngBase64(pngBase64, `punjabi-beats-replay-${stats.period}.png`, mode, summary)
        : await shareOrSaveReplayHubRecap(stats);
      if (mode === 'save' || outcome === 'saved') {
        useUi.getState().showToast('Replay card saved');
      } else if (outcome === 'copied') {
        useUi.getState().showToast('Replay summary copied');
      }
      setShareSheetOpen(false);
    } catch {
      useUi.getState().showToast('Could not share Replay');
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <LinearGradient colors={grad} style={s.root} testID="replay-story-modal">
        <View style={[s.inner, { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
          {/* Segmented progress bar */}
          <View style={s.progressRow}>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Pressable key={i} onPress={() => setSlide(i)} style={s.progressTrack}>
                <View style={[s.progressFill, { opacity: i <= slide ? 1 : 0.28 }]} />
              </Pressable>
            ))}
          </View>

          {/* Header */}
          <View style={s.header}>
            <Text style={s.headerMeta}>{`Replay · ${stats.periodLabel}`}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={s.brand}>Punjabi Beats</Text>
              <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close Replay" style={s.closeBtn}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              </Pressable>
            </View>
          </View>

          {/* Tappable Slide Body */}
          <Pressable
            style={s.body}
            onPress={() => setSlide((prev) => (prev + 1) % totalSlides)}
          >
            {slide === 0 && (
              <>
                <Text style={s.heroTitle}>
                  Your <Text style={{ fontFamily: FONT_BOLD }}>Replay</Text> is ready.
                </Text>
                <View style={s.collageBox}>
                  {covers[0] ? <Image source={{ uri: covers[0] }} style={s.collageMain} contentFit="cover" /> : <View style={[s.collageMain, s.collagePlaceholder]} />}
                  {covers[1] ? <Image source={{ uri: covers[1] }} style={[s.collageFloat, { top: 10, left: 10, transform: [{ rotate: '-10deg' }] }]} contentFit="cover" /> : null}
                  {covers[2] ? <Image source={{ uri: covers[2] }} style={[s.collageFloat, { top: 4, right: 16, transform: [{ rotate: '8deg' }] }]} contentFit="cover" /> : null}
                  {topArtist?.artwork ? <Image source={{ uri: topArtist.artwork }} style={[s.collageCircle, { bottom: -10, alignSelf: 'center' }]} contentFit="cover" /> : null}
                </View>
                <Text style={s.footerNote}>
                  Built privately from your listening history on this device.
                </Text>
              </>
            )}

            {slide === 1 && (
              <>
                <Text style={s.heroTitle}>
                  You spent <Text style={{ fontFamily: FONT_BOLD }}>{`${stats.totalMinutes} minutes`}</Text> with music.
                </Text>
                <View style={s.collageBox}>
                  {covers[0] ? <Image source={{ uri: covers[0] }} style={s.collageMain} contentFit="cover" /> : <View style={[s.collageMain, s.collagePlaceholder]} />}
                  {covers[1] ? <Image source={{ uri: covers[1] }} style={[s.collageFloat, { top: 10, left: 10, transform: [{ rotate: '-10deg' }] }]} contentFit="cover" /> : null}
                  {covers[2] ? <Image source={{ uri: covers[2] }} style={[s.collageFloat, { top: 4, right: 16, transform: [{ rotate: '8deg' }] }]} contentFit="cover" /> : null}
                </View>
                <Text style={s.footerNote}>
                  {`Across ${stats.totalPlays} plays, mostly around ${stats.peakHourLabel}.`}
                </Text>
              </>
            )}

            {slide === 2 && (
              <>
                <Text style={s.heroTitle}>
                  {`${stats.periodLabel}, `}
                  <Text style={{ fontFamily: FONT_BOLD }}>One artist</Text> kept coming back.
                </Text>
                {topArtist ? (
                  <View style={s.spotlightRow}>
                    {topArtist.artwork ? (
                      <Image source={{ uri: topArtist.artwork }} style={s.spotlightCircle} contentFit="cover" />
                    ) : (
                      <View style={[s.spotlightCircle, s.collagePlaceholder]} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={s.spotlightName}>{topArtist.name}</Text>
                      <Text style={s.spotlightSub}>{`${Math.round(topArtist.totalSec / 60)} min · ${topArtist.plays} plays`}</Text>
                    </View>
                  </View>
                ) : null}
                <View style={s.rankList}>
                  {stats.topArtists.slice(1, 5).map((a, i) => (
                    <View key={a.name} style={s.rankRow}>
                      <Text style={s.rankIndex}>{i + 2}</Text>
                      <View style={s.rankCircle}>
                        {a.artwork ? <Image source={{ uri: a.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                      </View>
                      <Text numberOfLines={1} style={s.rankName}>{a.name}</Text>
                      <Text style={s.rankMins}>{`${Math.round(a.totalSec / 60)} min`}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {slide === 3 && (
              <>
                <Text style={s.heroTitle}>
                  In total, <Text style={{ fontFamily: FONT_BOLD }}>{`${stats.topSongs.length} songs`}</Text> filled your {stats.periodLabel.toLowerCase()}.
                </Text>
                {topSong ? (
                  <View style={s.spotlightRow}>
                    {topSong.artwork ? (
                      <Image source={{ uri: topSong.artwork }} style={s.spotlightSquare} contentFit="cover" />
                    ) : (
                      <View style={[s.spotlightSquare, s.collagePlaceholder]} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={s.spotlightName}>{topSong.title}</Text>
                      <Text numberOfLines={1} style={s.spotlightSub}>{`${topSong.artist}\n${Math.round(topSong.totalSec / 60)} min · ${topSong.plays} plays`}</Text>
                    </View>
                  </View>
                ) : null}
                <View style={s.rankList}>
                  {stats.topSongs.slice(1, 5).map((song, i) => (
                    <View key={song.songId} style={s.rankRow}>
                      <Text style={s.rankIndex}>{i + 2}</Text>
                      <View style={s.rankSquare}>
                        {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                      </View>
                      <Text numberOfLines={1} style={s.rankName}>{song.title}</Text>
                      <Text style={s.rankMins}>{`${Math.round(song.totalSec / 60)} min`}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {slide === 4 && (
              <>
                <Text style={s.heroTitle}>
                  Your <Text style={{ fontFamily: FONT_BOLD }}>Top Album</Text> stayed on repeat.
                </Text>
                {topAlbum ? (
                  <View style={s.spotlightRow}>
                    {topAlbum.artwork ? (
                      <Image source={{ uri: topAlbum.artwork }} style={s.spotlightSquare} contentFit="cover" />
                    ) : (
                      <View style={[s.spotlightSquare, s.collagePlaceholder]} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={s.spotlightName}>{topAlbum.album}</Text>
                      <Text numberOfLines={1} style={s.spotlightSub}>{`${topAlbum.artist}\n${Math.round(topAlbum.totalSec / 60)} min · ${topAlbum.plays} plays`}</Text>
                    </View>
                  </View>
                ) : (
                  <Text style={s.footerNote}>No album plays recorded yet.</Text>
                )}
                <View style={s.rankList}>
                  {stats.topAlbums.slice(1, 5).map((al, i) => (
                    <View key={al.album} style={s.rankRow}>
                      <Text style={s.rankIndex}>{i + 2}</Text>
                      <View style={s.rankSquare}>
                        {al.artwork ? <Image source={{ uri: al.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                      </View>
                      <Text numberOfLines={1} style={s.rankName}>{al.album}</Text>
                      <Text style={s.rankMins}>{`${Math.round(al.totalSec / 60)} min`}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {slide === 5 && (
              <>
                <Text style={s.heroTitle}>
                  Your peak listening hour was <Text style={{ fontFamily: FONT_BOLD }}>{stats.peakHourLabel}</Text>.
                </Text>
                <View style={s.collageBox}>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 64, color: '#FFFFFF' }}>{stats.peakHourLabel}</Text>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 16, color: 'rgba(255,255,255,0.75)', marginTop: 8 }}>
                    {`${stats.totalPlays} total plays · ${stats.totalMinutes} minutes`}
                  </Text>
                </View>
                <Text style={s.footerNote}>
                  {`Average session: ${stats.totalPlays ? Math.max(1, Math.round(stats.totalMinutes / stats.totalPlays)) : 0} min per play.`}
                </Text>
              </>
            )}

            {slide === 6 && (
              <>
                <Text style={s.heroTitle}>
                  Your <Text style={{ fontFamily: FONT_BOLD }}>Replay</Text> Summary.
                </Text>
                <View style={s.rankList}>
                  <View style={s.rankRow}>
                    <Text style={s.rankName}>Minutes listened</Text>
                    <Text style={s.rankMins}>{`${stats.totalMinutes} min`}</Text>
                  </View>
                  <View style={s.rankRow}>
                    <Text style={s.rankName}>Total plays (30s+)</Text>
                    <Text style={s.rankMins}>{`${stats.totalPlays}`}</Text>
                  </View>
                  <View style={s.rankRow}>
                    <Text style={s.rankName}>Top artist</Text>
                    <Text style={s.rankMins}>{topArtist?.name || '—'}</Text>
                  </View>
                  <View style={s.rankRow}>
                    <Text style={s.rankName}>Top song</Text>
                    <Text style={s.rankMins}>{topSong?.title || '—'}</Text>
                  </View>
                  <View style={s.rankRow}>
                    <Text style={s.rankName}>Top album</Text>
                    <Text style={s.rankMins}>{topAlbum?.album || '—'}</Text>
                  </View>
                </View>
                <Text style={s.footerNote}>
                  {`Punjabi Beats Listener · Member since ${stats.memberSinceLabel}`}
                </Text>
              </>
            )}
          </Pressable>

          {/* Bottom-right share FAB */}
          <View style={s.bottomBar}>
            <Text style={s.tapHint}>Tap anywhere for next</Text>
            <Pressable
              testID="replay-story-share"
              onPress={() => setShareSheetOpen(true)}
              style={({ pressed }) => [s.shareFab, pressed && { opacity: 0.75 }]}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Pressable>
          </View>
        </View>

        {/* Share my Replay preview bottom sheet */}
        <Modal
          visible={shareSheetOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setShareSheetOpen(false)}
        >
          <View style={s.sheetBackdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setShareSheetOpen(false)} />
            <View style={s.shareSheet}>
              <View style={s.sheetHandle} />
              <Text style={s.sheetTitle}>Share my Replay</Text>
              <Text style={s.sheetSub}>A polished card with your main listening highlights.</Text>

              <LinearGradient colors={grad} style={s.previewCard}>
                <View style={s.previewTop}>
                  <Text style={s.previewMeta}>{`Replay · ${stats.periodLabel}`}</Text>
                  <Text style={s.previewBrand}>Punjabi Beats</Text>
                </View>
                <Text style={s.previewSince}>{`PUNJABI BEATS LISTENER · MEMBER SINCE ${stats.memberSinceLabel}`}</Text>
                <Text style={s.previewHeadline}>
                  {slide === 2 && topArtist
                    ? `${topArtist.name} kept coming back.`
                    : slide === 3 && topSong
                      ? `${topSong.title} led your ${stats.periodLabel.toLowerCase()}.`
                      : `You spent ${stats.totalMinutes} minutes with music.`}
                </Text>
                <View style={s.previewCollage}>
                  {covers[0] ? <Image source={{ uri: covers[0] }} style={s.previewMainImg} contentFit="cover" /> : null}
                  {covers[1] ? <Image source={{ uri: covers[1] }} style={[s.previewSubImg, { top: 4, left: 10 }]} contentFit="cover" /> : null}
                  {covers[2] ? <Image source={{ uri: covers[2] }} style={[s.previewSubImg, { top: 0, right: 12 }]} contentFit="cover" /> : null}
                </View>
                <Text style={s.previewFoot}>Counted on this device with Punjabi Beats</Text>
              </LinearGradient>

              <View style={s.sheetActions}>
                <Pressable
                  testID="replay-sheet-save"
                  disabled={sharing}
                  onPress={() => void handleShareAction('save')}
                  style={({ pressed }) => [s.saveBtn, (pressed || sharing) && { opacity: 0.75 }]}
                >
                  <Text style={s.saveBtnText}>Save</Text>
                </Pressable>
                <Pressable
                  testID="replay-sheet-share"
                  disabled={sharing}
                  onPress={() => void handleShareAction('share')}
                  style={({ pressed }) => [s.shareBtn, (pressed || sharing) && { opacity: 0.85 }]}
                >
                  <Text style={s.shareBtnText}>{sharing ? 'Sharing…' : 'Share'}</Text>
                </Pressable>
              </View>

              {/* Offscreen SVG rendered to PNG bitmap for Snapchat / WhatsApp / Instagram share */}
              <View style={s.offscreenSvg} pointerEvents="none">
                <Svg ref={exportSvgRef} width={540} height={960} viewBox="0 0 1080 1920">
                  <Defs>
                    <SvgGrad id="rg" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0%" stopColor={grad[0]} />
                      <Stop offset="55%" stopColor={grad[1]} />
                      <Stop offset="100%" stopColor={grad[2]} />
                    </SvgGrad>
                    <ClipPath id="clipMain">
                      <Rect x={340} y={520} width={400} height={400} rx={36} />
                    </ClipPath>
                    <ClipPath id="clipSub1">
                      <Rect x={140} y={460} width={210} height={210} rx={24} />
                    </ClipPath>
                    <ClipPath id="clipSub2">
                      <Rect x={730} y={450} width={210} height={210} rx={24} />
                    </ClipPath>
                  </Defs>
                  <Rect width={1080} height={1920} rx={48} fill="url(#rg)" />
                  <SvgText x={72} y={130} fill="#FFFFFF" fontSize={36} fontWeight="700">
                    {`Replay · ${stats.periodLabel}`}
                  </SvgText>
                  <SvgText x={72} y={185} fill="rgba(255,255,255,0.72)" fontSize={22} fontWeight="600">
                    {`PUNJABI BEATS LISTENER · MEMBER SINCE ${stats.memberSinceLabel}`}
                  </SvgText>
                  <SvgText x={72} y={320} fill="#FFFFFF" fontSize={68} fontWeight="800">
                    {slide === 2 && topArtist
                      ? topArtist.name
                      : slide === 3 && topSong
                        ? topSong.title
                        : slide === 4 && topAlbum
                          ? topAlbum.album
                          : `${stats.totalMinutes} minutes`}
                  </SvgText>
                  <SvgText x={72} y={395} fill="rgba(255,255,255,0.85)" fontSize={38} fontWeight="500">
                    {slide === 2 && topArtist
                      ? `Top artist · ${topArtist.plays} plays`
                      : slide === 3 && topSong
                        ? `${topSong.artist} · ${topSong.plays} plays`
                        : slide === 4 && topAlbum
                          ? `${topAlbum.artist} · ${topAlbum.plays} plays`
                          : `Across ${stats.totalPlays} plays · Peak ${stats.peakHourLabel}`}
                  </SvgText>
                  {coverDataUris[1] && (
                    <SvgImage
                      href={coverDataUris[1]}
                      x={140}
                      y={460}
                      width={210}
                      height={210}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath="url(#clipSub1)"
                    />
                  )}
                  {coverDataUris[2] && (
                    <SvgImage
                      href={coverDataUris[2]}
                      x={730}
                      y={450}
                      width={210}
                      height={210}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath="url(#clipSub2)"
                    />
                  )}
                  {coverDataUris[0] && (
                    <SvgImage
                      href={coverDataUris[0]}
                      x={340}
                      y={520}
                      width={400}
                      height={400}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath="url(#clipMain)"
                    />
                  )}
                  {stats.topArtists.slice(0, 5).map((a, idx) => (
                    <SvgText key={a.name} x={72} y={1020 + idx * 66} fill="#FFFFFF" fontSize={32} fontWeight="600">
                      {`${idx + 1}. ${a.name} (${Math.round(a.totalSec / 60)} min)`}
                    </SvgText>
                  ))}
                  {stats.topSongs.slice(0, 5).map((song, idx) => (
                    <SvgText key={song.songId} x={72} y={1400 + idx * 66} fill="#FFE08A" fontSize={30} fontWeight="600">
                      {`${idx + 1}. ${song.title} — ${song.artist}`}
                    </SvgText>
                  ))}
                  <SvgText x={72} y={1820} fill="rgba(255,255,255,0.65)" fontSize={26}>
                    Counted on this device with Punjabi Beats
                  </SvgText>
                </Svg>
              </View>
            </View>
          </View>
        </Modal>
      </LinearGradient>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, paddingHorizontal: 22 },
  progressRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  progressTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  progressFill: { width: '100%', height: '100%', backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  headerMeta: { fontFamily: FONT_SEMI, fontSize: 15, color: '#FFFFFF' },
  brand: { fontFamily: FONT_BOLD, fontSize: 15, color: '#FFFFFF' },
  closeBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, justifyContent: 'space-between', paddingBottom: 18 },
  heroTitle: { fontFamily: FONT_MED, fontSize: 32, lineHeight: 38, color: 'rgba(255,255,255,0.88)' },
  collageBox: { height: 280, alignItems: 'center', justifyContent: 'center', marginVertical: 16 },
  collageMain: { width: 170, height: 170, borderRadius: 18 },
  collageFloat: { position: 'absolute', width: 92, height: 92, borderRadius: 12 },
  collageCircle: { position: 'absolute', width: 82, height: 82, borderRadius: 41, borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)' },
  collagePlaceholder: { backgroundColor: 'rgba(255,255,255,0.14)' },
  footerNote: { fontFamily: FONT_MED, fontSize: 16, color: 'rgba(255,255,255,0.78)', lineHeight: 22 },
  spotlightRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 14 },
  spotlightCircle: { width: 112, height: 112, borderRadius: 56, borderWidth: 2, borderColor: 'rgba(255,255,255,0.28)' },
  spotlightSquare: { width: 112, height: 112, borderRadius: 14 },
  spotlightName: { fontFamily: FONT_BOLD, fontSize: 25, color: '#FFFFFF' },
  spotlightSub: { fontFamily: FONT_MED, fontSize: 15, color: 'rgba(255,255,255,0.75)', marginTop: 4, lineHeight: 21 },
  rankList: { gap: 12, marginTop: 6 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rankIndex: { fontFamily: FONT_SEMI, fontSize: 16, color: 'rgba(255,255,255,0.65)', width: 18 },
  rankCircle: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)' },
  rankSquare: { width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)' },
  rankName: { flex: 1, fontFamily: FONT_SEMI, fontSize: 16, color: '#FFFFFF' },
  rankMins: { fontFamily: FONT_MED, fontSize: 14, color: 'rgba(255,255,255,0.68)' },
  bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  tapHint: { fontFamily: FONT_MED, fontSize: 12, color: 'rgba(255,255,255,0.55)' },
  shareFab: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  shareSheet: { backgroundColor: '#121216', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28, alignItems: 'center', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  sheetHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)', marginBottom: 16 },
  sheetTitle: { fontFamily: FONT_BOLD, fontSize: 22, color: '#FFFFFF', alignSelf: 'flex-start' },
  sheetSub: { fontFamily: FONT_MED, fontSize: 13.5, color: 'rgba(255,255,255,0.65)', alignSelf: 'flex-start', marginTop: 4, marginBottom: 18 },
  previewCard: { width: 196, height: 310, borderRadius: 18, padding: 14, justifyContent: 'space-between', marginBottom: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  previewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewMeta: { fontFamily: FONT_SEMI, fontSize: 9, color: '#FFFFFF' },
  previewBrand: { fontFamily: FONT_BOLD, fontSize: 9, color: '#FFFFFF' },
  previewSince: { fontFamily: FONT_MED, fontSize: 6.5, color: 'rgba(255,255,255,0.65)', letterSpacing: 0.4, marginTop: -4 },
  previewHeadline: { fontFamily: FONT_BOLD, fontSize: 14, color: '#FFFFFF', lineHeight: 18 },
  previewCollage: { height: 130, alignItems: 'center', justifyContent: 'center' },
  previewMainImg: { width: 84, height: 84, borderRadius: 10 },
  previewSubImg: { position: 'absolute', width: 46, height: 46, borderRadius: 8 },
  previewFoot: { fontFamily: FONT_MED, fontSize: 7.5, color: 'rgba(255,255,255,0.58)' },
  sheetActions: { width: '100%', flexDirection: 'row', gap: 12 },
  saveBtn: { flex: 1, height: 48, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { fontFamily: FONT_SEMI, fontSize: 15, color: '#FFFFFF' },
  shareBtn: { flex: 1, height: 48, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shareBtnText: { fontFamily: FONT_BOLD, fontSize: 15, color: '#111111' },
  offscreenSvg: { position: 'absolute', left: -9999, top: -9999, opacity: 0 },
});
