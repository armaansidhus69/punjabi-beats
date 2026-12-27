import { useMemo } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { useLibrary } from '../src/store/library';
import {
  getInviteEmptyState,
  useCollaborationInvite,
} from '../src/store/collaborationInvite';
import { isFeatureEnabled, useFeatureFlags } from '../src/store/featureFlags';
import { useUi } from '../src/store/ui';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { UI } from '../src/theme/glass';
import { useScale } from '../src/theme/layout';

/**
 * Portrait-locked fullscreen Invite Story destination (Expo Router equivalent of
 * InviteStoryContainerActivity) rendering StoryData: cover, owner, members, genres,
 * and Share Sheet / copy invite link actions.
 */
export default function InviteStoryScreen() {
  const params = useLocalSearchParams<{ playlistId?: string }>();
  const k = useScale();
  const flags = useFeatureFlags((s) => s.flags);
  const enabled = isFeatureEnabled(flags, 'playlist_collaboration_invite_enabled');

  const playlists = useLibrary((s) => s.playlists);
  const getStoryData = useCollaborationInvite((s) => s.getStoryData);
  const openClaimDialog = useCollaborationInvite((s) => s.openClaimDialog);
  const records = useCollaborationInvite((s) => s.records);

  const playlist = useMemo(() => {
    const pid = typeof params.playlistId === 'string' ? params.playlistId : '';
    return playlists.find((p) => p.id === pid) ?? playlists[0] ?? null;
  }, [params.playlistId, playlists]);

  const story = useMemo(() => {
    if (!playlist) return null;
    return getStoryData({
      playlistId: playlist.id,
      playlistName: playlist.name,
      songs: playlist.songs,
    });
  }, [playlist, getStoryData, records]);

  if (!enabled || !story) {
    return (
      <View style={s.fallbackRoot} testID="invite-story-disabled">
        <Text style={s.fallbackTitle}>
          {!enabled ? 'Collaboration invites are currently disabled.' : 'Playlist not found.'}
        </Text>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
          style={s.primaryBtn}
        >
          <Text style={s.primaryBtnText}>Back to Library</Text>
        </Pressable>
      </View>
    );
  }

  const emptyState = getInviteEmptyState(story.members);

  const handleShare = async () => {
    const message = `Collaborate with me on "${story.playlistName}" on Punjabi Beats!\n${story.inviteUrl}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: story.playlistName, text: message, url: story.inviteUrl });
          useUi.getState().showToast('Invite shared');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(story.inviteUrl).catch(() => {});
        useUi.getState().showToast('Invite link copied');
        return;
      }
    }
    try {
      await Share.share({ title: `Collaborate on ${story.playlistName}`, message });
    } catch {
      useUi.getState().showToast('Could not open share sheet');
    }
  };

  return (
    <View style={s.root} testID="invite-story-screen">
      {story.coverUrl ? (
        <Image source={{ uri: story.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <BlurView intensity={75} tint="dark" style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={['rgba(10,12,18,0.55)', 'rgba(10,12,18,0.88)', '#050608']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Top story progress & close button */}
      <View style={[s.topBar, { paddingHorizontal: 20 * k, paddingTop: 16 * k }]}>
        <View style={s.progressTrack}>
          <View style={s.progressFill} />
        </View>
        <View style={s.headerRow}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: 'rgba(255,255,255,0.85)' }}>
            COLLABORATION INVITE
          </Text>
          <Pressable
            hitSlop={10}
            testID="invite-story-close"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
            style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.75 }]}
          >
            <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
              <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
            </Svg>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 22 * k, paddingBottom: 36 * k, alignItems: 'center' }}
        showsVerticalScrollIndicator={false}
      >
        {/* Story Card Preview */}
        <View style={[s.storyCard, { borderRadius: 24 * k, padding: 20 * k, marginTop: 14 * k }]}>
          <View style={[s.coverBox, { borderRadius: 16 * k }]}>
            {story.coverUrl ? (
              <Image source={{ uri: story.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <Text style={{ fontSize: 42 * k, color: '#FFE08A' }}>✦</Text>
            )}
          </View>

          <Text numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF', marginTop: 16 * k }}>
            {story.playlistName}
          </Text>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.72)', marginTop: 4 * k }}>
            {`By ${story.owner.displayName} · ${story.songCount} ${story.songCount === 1 ? 'song' : 'songs'}`}
          </Text>

          {/* Top Genres */}
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#FFE08A', letterSpacing: 0.8, marginTop: 16 * k, marginBottom: 8 * k }}>
            TOP GENRES
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k }}>
            {story.genres.map((g) => (
              <View key={g.name} style={s.genreChip}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>
                  {`${g.name} · ${g.percentage}%`}
                </Text>
              </View>
            ))}
          </View>

          {/* Members / Empty State */}
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: 'rgba(255,255,255,0.65)', letterSpacing: 0.8, marginTop: 18 * k, marginBottom: 8 * k }}>
            COLLABORATORS
          </Text>
          {emptyState.isEmpty ? (
            <View testID="invite-story-empty" style={s.emptyBox}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>{emptyState.title}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
                {emptyState.subtitle}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 8 * k }}>
              {story.members.map((m) => (
                <View key={m.user.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                    <View style={s.avatar}>
                      <Text style={{ fontFamily: FONT_BOLD, fontSize: 13 * k, color: '#111111' }}>
                        {m.user.displayName.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                      {m.user.displayName}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FFE08A', textTransform: 'capitalize' }}>
                    {m.role}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Share & Claim Preview Actions */}
        <View style={{ width: '100%', maxWidth: 380, gap: 10 * k, marginTop: 20 * k }}>
          <Pressable
            testID="invite-story-share"
            onPress={() => void handleShare()}
            style={({ pressed }) => [s.primaryBtn, { width: '100%' }, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.primaryBtnText}>Share invite link</Text>
          </Pressable>

          <Pressable
            testID="invite-story-preview-claim"
            onPress={() =>
              openClaimDialog({
                inviteToken: story.inviteToken,
                playlistId: story.playlistId,
                requestedPermission: 'edit',
                playlistName: story.playlistName,
                inviterName: story.owner.displayName,
              })
            }
            style={({ pressed }) => [s.secondaryBtn, pressed && { opacity: 0.78 }]}
          >
            <Text style={s.secondaryBtnText}>Preview claim dialog</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050608' },
  fallbackRoot: { flex: 1, backgroundColor: '#050608', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  fallbackTitle: { fontFamily: FONT_SEMI, fontSize: 16, color: '#FFFFFF', textAlign: 'center' },
  topBar: { gap: 12, marginBottom: 6 },
  progressTrack: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  progressFill: { width: '100%', height: '100%', backgroundColor: '#FFFFFF' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  coverBox: {
    width: '100%',
    aspectRatio: 1,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  genreChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  emptyBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFE08A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    backgroundColor: UI.primaryBg,
    height: 48,
    paddingHorizontal: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: FONT_SEMI, fontSize: 15, color: UI.primaryText },
  secondaryBtn: {
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: FONT_SEMI, fontSize: 14, color: '#FFFFFF' },
});
