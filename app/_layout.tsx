import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { C } from '../src/theme/tokens';
import { NavDock } from '../src/components/NavDock';
import { MiniPlayer } from '../src/components/MiniPlayer';
import { BackgroundImportBar } from '../src/components/BackgroundImportBar';
import { SpotifyImportModal } from '../src/components/SpotifyImportModal';
import { AppUpdateModal } from '../src/components/AppUpdateModal';
import { PlayerDeck } from '../src/components/PlayerDeck';
import { BootSplash } from '../src/components/BootSplash';
import { ToastHost } from '../src/components/ToastHost';
import { G } from '../src/theme/glass';

function Chrome({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const showChrome = pathname !== '/lyrics';
  return (
    <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: G.bg }]}>
      <View style={s.screen}>{children}</View>
      {showChrome && <BackgroundImportBar />}
      <MiniPlayer aboveDock={showChrome} />
      {showChrome && <NavDock />}
      <SpotifyImportModal />
      <AppUpdateModal />
      <PlayerDeck />
      <ToastHost />
    </View>
  );
}

export default function Layout() {
  const [booted, setBooted] = useState(false);
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('pb-dark-scrollbars')) return;
    const style = document.createElement('style');
    style.id = 'pb-dark-scrollbars';
    style.textContent = `
      :root, html, body { background-color: #000000; color-scheme: dark; }
      * { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.16) transparent; }
      *::-webkit-scrollbar { width: 5px; height: 5px; }
      *::-webkit-scrollbar-track { background: transparent; }
      *::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.16); border-radius: 999px; }
      *::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.30); }
      input:focus, textarea:focus { outline: none; }
    `;
    document.head.appendChild(style);
  }, []);

  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {!booted && <BootSplash onDone={() => setBooted(true)} />}
      <Chrome>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: C.bg },
            animation: 'fade',
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="search" />
          <Stack.Screen name="artist" />
          <Stack.Screen name="album" />
          <Stack.Screen name="jam" />
          <Stack.Screen name="explore" />
          <Stack.Screen name="radio" />
          <Stack.Screen name="library" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="lyrics" />
        </Stack>
      </Chrome>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  screen: { flex: 1 },
});
