import { Modal, StyleSheet, View } from 'react-native';
import { usePlayer } from '../store/player';
import { GlassPlayer } from './player/GlassPlayer';

/** Full player — Liquid Glass only. */
export function PlayerDeck() {
  const current = usePlayer((s) => s.current);
  const expanded = usePlayer((s) => s.expanded);
  const setExpanded = usePlayer((s) => s.setExpanded);

  if (!current) return null;

  return (
    <Modal visible={expanded} animationType="slide" statusBarTranslucent onRequestClose={() => setExpanded(false)}>
      <View style={s.root} testID="glass-full-player">
        <GlassPlayer />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
});
