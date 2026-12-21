import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';
import { FONT_MED } from '../src/theme/fonts';

export default function SongDeepLink() {
  const params = useLocalSearchParams<{ id?: string; songId?: string; title?: string; artist?: string }>();
  const playSong = usePlayer((s) => s.playSong);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const [status, setStatus] = useState('Opening shared song...');

  useEffect(() => {
    let alive = true;
    const rawId = typeof params.songId === 'string' ? params.songId : params.id;
    const id = typeof rawId === 'string' ? rawId : '';
    const title = typeof params.title === 'string' ? params.title : '';
    const artist = typeof params.artist === 'string' ? params.artist : '';
    const query = [title, artist].filter(Boolean).join(' ') || id;

    if (!query) {
      router.replace('/');
      return;
    }

    searchSongsWithFallback(query, 10)
      .then((results) => {
        if (!alive) return;
        const match =
          results.find((s) => id && s.id === id) ??
          results.find((s) => title && s.title.toLowerCase() === title.toLowerCase()) ??
          results[0];
        if (match) {
          playSong(match, results, 'Shared Link');
          setExpanded(true);
        } else {
          useUi.getState().showToast('Could not find shared song');
        }
        router.replace('/');
      })
      .catch(() => {
        if (!alive) return;
        setStatus('Could not load song');
        setTimeout(() => { if (alive) router.replace('/'); }, 800);
      });

    return () => { alive = false; };
  }, [params.id, params.songId, params.title, params.artist, playSong, setExpanded]);

  return (
    <View style={{ flex: 1, backgroundColor: '#050805', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <ActivityIndicator color="#FFFFFF" />
      <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: '#A1A1AA' }}>{status}</Text>
    </View>
  );
}
