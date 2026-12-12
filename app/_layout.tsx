import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { C } from '../src/theme/tokens';
import { NavDock } from '../src/components/NavDock';
import { MiniPlayer } from '../src/components/MiniPlayer';
import { PlayerDeck } from '../src/components/PlayerDeck';
import { BootSplash } from '../src/components/BootSplash';
import { useState } from 'react';
import { useUi } from '../src/store/ui';
import { G } from '../src/theme/glass';

function Chrome({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const mode = useUi((s) => s.mode);
  return (
    <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: mode === 'glass' ? G.bg : C.bg }]}>
      <View style={s.screen}>{children}</View>
      <MiniPlayer />
      <NavDock />
      <PlayerDeck />
    </View>
  );
}

export default function Layout() {
  const [booted, setBooted] = useState(false);
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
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
