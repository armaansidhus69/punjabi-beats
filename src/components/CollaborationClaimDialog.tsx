import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useCollaborationInvite } from '../store/collaborationInvite';
import { isFeatureEnabled, useFeatureFlags } from '../store/featureFlags';
import { useLibrary } from '../store/library';
import { useUi } from '../store/ui';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

export function CollaborationClaimDialog() {
  const flags = useFeatureFlags((s) => s.flags);
  const enabled = isFeatureEnabled(flags, 'playlist_collaboration_invite_enabled');
  const pendingClaim = useCollaborationInvite((s) => s.pendingClaim);
  const acceptClaim = useCollaborationInvite((s) => s.acceptClaim);
  const declineClaim = useCollaborationInvite((s) => s.declineClaim);
  const playlists = useLibrary((s) => s.playlists);

  if (!enabled || !pendingClaim) return null;

  const matched = playlists.find((p) => p.id === pendingClaim.playlistId);
  const playlistTitle = pendingClaim.playlistName || matched?.name || 'Shared Playlist';
  const inviter = pendingClaim.inviterName || 'A friend';
  const permissionText =
    pendingClaim.requestedPermission === 'edit'
      ? 'Can add, reorder, and remove songs'
      : 'View and listen only';

  const handleAccept = () => {
    const res = acceptClaim({
      id: `collab_${Date.now().toString(36)}`,
      displayName: 'Collaborator',
      avatarUrl: null,
    });
    if (res.accepted) {
      useUi.getState().showToast(`Joined "${playlistTitle}" as collaborator`);
    } else {
      useUi.getState().showToast(res.reason || 'Could not claim invite');
    }
  };

  const handleDecline = () => {
    declineClaim();
    useUi.getState().showToast('Invite declined');
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleDecline}>
      <View style={s.backdrop} testID="collaboration-claim-dialog">
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={s.card}>
          <Text style={s.eyebrow}>PLAYLIST COLLABORATION</Text>
          <Text style={s.title}>{playlistTitle}</Text>
          <Text style={s.subtitle}>{`${inviter} invited you to collaborate on this playlist.`}</Text>

          <View style={s.permBox}>
            <Text style={s.permLabel}>Requested permission</Text>
            <Text style={s.permValue}>{permissionText}</Text>
          </View>

          <View style={s.actions}>
            <Pressable
              testID="claim-decline"
              onPress={handleDecline}
              style={({ pressed }) => [s.declineBtn, pressed && { opacity: 0.75 }]}
            >
              <Text style={s.declineText}>Decline</Text>
            </Pressable>
            <Pressable
              testID="claim-accept"
              onPress={handleAccept}
              style={({ pressed }) => [s.acceptBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={s.acceptText}>Accept</Text>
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
    backgroundColor: UI.backdrop,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: UI.dialogBg,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: UI.border,
    padding: 22,
  },
  eyebrow: {
    fontFamily: FONT_SEMI,
    fontSize: 11,
    color: '#FFE08A',
    letterSpacing: 1,
  },
  title: {
    fontFamily: FONT_BOLD,
    fontSize: 20,
    color: UI.text,
    marginTop: 6,
  },
  subtitle: {
    fontFamily: FONT_MED,
    fontSize: 13.5,
    color: UI.muted,
    marginTop: 6,
    lineHeight: 19,
  },
  permBox: {
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: UI.cardBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  permLabel: {
    fontFamily: FONT_MED,
    fontSize: 11.5,
    color: UI.muted,
  },
  permValue: {
    fontFamily: FONT_SEMI,
    fontSize: 13.5,
    color: UI.text,
    marginTop: 3,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  declineBtn: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    backgroundColor: UI.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineText: { fontFamily: FONT_SEMI, fontSize: 14, color: UI.text },
  acceptBtn: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    backgroundColor: UI.primaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: { fontFamily: FONT_SEMI, fontSize: 14, color: UI.primaryText },
});
