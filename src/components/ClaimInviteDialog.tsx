import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSharedBlend } from '../store/sharedBlend';
import { useUi } from '../store/ui';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

export function ClaimInviteDialog() {
  const pending = useSharedBlend((s) => s.pendingBlendClaim);
  const myName = useSharedBlend((s) => s.myName);
  const joinSharedBlend = useSharedBlend((s) => s.joinSharedBlend);
  const closeBlendClaim = useSharedBlend((s) => s.closeBlendClaim);

  const [displayName, setDisplayName] = useState(myName || 'Friend');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (pending) {
      setDisplayName(myName && myName !== 'Me' ? myName : '');
      setJoining(false);
    }
  }, [pending?.code, myName]);

  if (!pending) return null;

  const blend = pending.blend;
  const inviter = blend?.owner || blend?.members[0] || 'A friend';
  const coverUrl = blend?.songs.find((s) => s.artwork)?.artwork;

  const handleDecline = () => {
    closeBlendClaim();
    useUi.getState().showToast('Blend invite declined');
  };

  const handleAccept = async () => {
    if (joining) return;
    setJoining(true);
    try {
      const joined = await joinSharedBlend(pending.code, displayName.trim() || 'Friend');
      closeBlendClaim();
      useUi.getState().showToast(`Joined "${joined.name}"`);
    } catch (err) {
      useUi
        .getState()
        .showToast(err instanceof Error ? err.message : 'Could not join Shared Blend');
    } finally {
      setJoining(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleDecline}>
      <View style={s.backdrop} testID="claim-invite-dialog">
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={s.card}>
          <Text style={s.eyebrow}>SHARED BLEND INVITE</Text>

          {pending.loading ? (
            <View style={s.loadingBox}>
              <ActivityIndicator color="#FA243C" />
              <Text style={s.subtitle}>{`Loading blend ${pending.code}...`}</Text>
            </View>
          ) : pending.error || !blend ? (
            <>
              <Text style={s.title}>{`Blend ${pending.code}`}</Text>
              <Text style={s.subtitle}>{pending.error || 'Blend not found.'}</Text>
              <Pressable onPress={closeBlendClaim} style={s.declineBtn}>
                <Text style={s.declineText}>Close</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={s.headerRow}>
                {coverUrl ? (
                  <Image source={{ uri: coverUrl }} style={s.cover} />
                ) : (
                  <View style={[s.cover, s.coverFallback]}>
                    <Svg width={24} height={24} viewBox="0 0 24 24">
                      <Path
                        d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"
                        stroke="#FA243C"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </Svg>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={2}>
                    {blend.name}
                  </Text>
                  <Text style={s.meta}>
                    {`Invited by ${inviter} · ${blend.members.length} member${blend.members.length === 1 ? '' : 's'} · ${blend.songs.length} songs`}
                  </Text>
                </View>
              </View>

              <View style={s.permBox}>
                <Text style={s.permLabel}>Collaborator permissions</Text>
                <Text style={s.permValue}>
                  Can add, play, and remove songs with up to 10 friends in real time
                </Text>
              </View>

              <Text style={s.inputLabel}>Your display name</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Enter your name"
                placeholderTextColor="rgba(255,255,255,0.4)"
                style={s.input}
                maxLength={32}
              />

              <View style={s.actions}>
                <Pressable
                  testID="blend-claim-decline"
                  onPress={handleDecline}
                  style={({ pressed }) => [s.declineBtn, pressed && { opacity: 0.75 }]}
                >
                  <Text style={s.declineText}>Decline</Text>
                </Pressable>
                <Pressable
                  testID="blend-claim-accept"
                  onPress={handleAccept}
                  disabled={joining}
                  style={({ pressed }) => [
                    s.acceptBtn,
                    (pressed || joining) && { opacity: 0.8 },
                  ]}
                >
                  <Text style={s.acceptText}>{joining ? 'Joining...' : 'Accept'}</Text>
                </Pressable>
              </View>
            </>
          )}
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
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 20,
  },
  eyebrow: {
    color: '#FA243C',
    fontSize: 11,
    fontFamily: FONT_BOLD,
    letterSpacing: 1.1,
    marginBottom: 10,
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  cover: {
    width: 56,
    height: 56,
    borderRadius: 12,
  },
  coverFallback: {
    backgroundColor: 'rgba(250,36,60,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 19,
    fontFamily: FONT_BOLD,
  },
  meta: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 12,
    fontFamily: FONT_MED,
    marginTop: 2,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    fontFamily: FONT_MED,
    marginBottom: 14,
  },
  permBox: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    marginBottom: 14,
  },
  permLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontFamily: FONT_SEMI,
    marginBottom: 3,
  },
  permValue: {
    color: '#fff',
    fontSize: 13,
    fontFamily: FONT_MED,
  },
  inputLabel: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 12,
    fontFamily: FONT_SEMI,
    marginBottom: 6,
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    color: '#fff',
    fontFamily: FONT_MED,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  declineBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineText: {
    color: '#fff',
    fontSize: 14,
    fontFamily: FONT_SEMI,
  },
  acceptBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FA243C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: {
    color: '#fff',
    fontSize: 14,
    fontFamily: FONT_BOLD,
  },
});
