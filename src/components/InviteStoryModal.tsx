import { BlurView } from 'expo-blur';
import { Image, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { blendShareUrl } from '../api/deepLinks';
import { extractTopGenres } from '../store/collaborationInviteLogic';
import type { SharedBlend } from '../store/sharedBlend';
import { useUi } from '../store/ui';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

const AVATAR_COLORS = ['#FA243C', '#8B5CF6', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899'];

interface InviteStoryModalProps {
  visible: boolean;
  blend: SharedBlend | null;
  onClose: () => void;
}

export function InviteStoryModal({ visible, blend, onClose }: InviteStoryModalProps) {
  if (!visible || !blend) return null;

  const owner = blend.owner || blend.members[0] || 'You';
  const coverUrl = blend.songs.find((s) => s.artwork)?.artwork;
  const topGenres = extractTopGenres(blend.songs, 4);
  const shareUrl = blendShareUrl(blend.code);
  const visibleMembers = blend.members.slice(0, 6);
  const extraCount = Math.max(0, blend.members.length - visibleMembers.length);

  const copyToClipboard = async (text: string, toastMsg: string) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        useUi.getState().showToast(toastMsg);
        return;
      } catch {
        // fallback to Share sheet below
      }
    }
    try {
      await Share.share({ message: text, title: blend.name });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleCopyCode = () => void copyToClipboard(blend.code, `Copied blend code ${blend.code}`);

  const handleCopyLink = () => void copyToClipboard(shareUrl, 'Invite link copied');

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Join my Shared Blend "${blend.name}" on Punjabi Beats!\nCode: ${blend.code}\n${shareUrl}`,
        url: shareUrl,
        title: `Join ${blend.name}`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop} testID="invite-story-modal">
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />

        <View style={s.storyCard}>
          <View style={s.topBar}>
            <View style={s.badge}>
              <Svg width={12} height={12} viewBox="0 0 24 24">
                <Path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" fill="#fff" />
              </Svg>
              <Text style={s.badgeText}>BLEND INVITE STORY</Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn} hitSlop={10}>
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" />
              </Svg>
            </Pressable>
          </View>

          <View style={s.coverWrap}>
            {coverUrl ? (
              <Image source={{ uri: coverUrl }} style={s.coverImg} />
            ) : (
              <View style={[s.coverImg, s.coverFallback]}>
                <Svg width={48} height={48} viewBox="0 0 24 24">
                  <Path
                    d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
              </View>
            )}
          </View>

          <Text style={s.title} numberOfLines={2}>
            {blend.name}
          </Text>
          <Text style={s.meta}>
            {`Hosted by ${owner} · ${blend.members.length} collaborator${blend.members.length === 1 ? '' : 's'} · ${blend.songs.length} songs`}
          </Text>

          <View style={s.avatarRow}>
            {visibleMembers.map((member, idx) => (
              <View
                key={`${member}-${idx}`}
                style={[
                  s.avatar,
                  {
                    backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
                    marginLeft: idx === 0 ? 0 : -10,
                  },
                ]}
              >
                <Text style={s.avatarText}>{member.slice(0, 1).toUpperCase()}</Text>
              </View>
            ))}
            {extraCount > 0 && (
              <View style={[s.avatar, s.avatarExtra, { marginLeft: -10 }]}>
                <Text style={s.avatarText}>{`+${extraCount}`}</Text>
              </View>
            )}
          </View>
          <Text style={s.memberList} numberOfLines={2}>
            {blend.members.join(' · ')}
          </Text>

          {topGenres.length > 0 && (
            <View style={s.genreRow}>
              {topGenres.map((g) => (
                <View key={g.name} style={s.genrePill}>
                  <Text style={s.genreText}>{g.name}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={s.codeBox}>
            <Text style={s.codeLabel}>INVITE CODE</Text>
            <Text style={s.codeValue}>{blend.code}</Text>
          </View>

          <View style={s.actions}>
            <Pressable
              onPress={handleCopyCode}
              style={({ pressed }) => [s.secondaryBtn, pressed && { opacity: 0.75 }]}
            >
              <Svg width={15} height={15} viewBox="0 0 24 24">
                <Path
                  d="M9 9h11v11H9zM4 4h11v2H6v9H4z"
                  stroke="#fff"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
              <Text style={s.secondaryText}>Code</Text>
            </Pressable>
            <Pressable
              onPress={handleCopyLink}
              style={({ pressed }) => [s.secondaryBtn, pressed && { opacity: 0.75 }]}
            >
              <Svg width={15} height={15} viewBox="0 0 24 24">
                <Path
                  d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"
                  stroke="#fff"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
              <Text style={s.secondaryText}>Link</Text>
            </Pressable>
            <Pressable
              onPress={handleShare}
              style={({ pressed }) => [s.primaryBtn, pressed && { opacity: 0.85 }]}
            >
              <Svg width={15} height={15} viewBox="0 0 24 24">
                <Path
                  d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13"
                  stroke="#000"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
              <Text style={s.primaryText}>Share</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  storyCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: UI.dialogBg,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    padding: 20,
    alignItems: 'center',
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(250,36,60,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(250,36,60,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontFamily: FONT_BOLD,
    letterSpacing: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverWrap: {
    marginBottom: 14,
  },
  coverImg: {
    width: 156,
    height: 156,
    borderRadius: 20,
  },
  coverFallback: {
    backgroundColor: 'rgba(250,36,60,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 22,
    fontFamily: FONT_BOLD,
    textAlign: 'center',
  },
  meta: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontFamily: FONT_MED,
    textAlign: 'center',
    marginTop: 4,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: '#141418',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarExtra: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  avatarText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: FONT_BOLD,
  },
  memberList: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 12,
    fontFamily: FONT_MED,
    textAlign: 'center',
    marginTop: 6,
  },
  genreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  genrePill: {
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  genreText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: FONT_SEMI,
  },
  codeBox: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 14,
  },
  codeLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 10,
    fontFamily: FONT_BOLD,
    letterSpacing: 1,
  },
  codeValue: {
    color: '#fff',
    fontSize: 22,
    fontFamily: FONT_BOLD,
    letterSpacing: 4,
    marginTop: 2,
  },
  actions: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  secondaryText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: FONT_SEMI,
  },
  primaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#fff',
  },
  primaryText: {
    color: '#000',
    fontSize: 13,
    fontFamily: FONT_BOLD,
  },
});
