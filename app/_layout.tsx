import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import * as Linking from 'expo-linking';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScale } from '../src/theme/layout';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { C } from '../src/theme/tokens';
import { NavDock } from '../src/components/NavDock';
import { MiniPlayer } from '../src/components/MiniPlayer';
import { BackgroundImportBar } from '../src/components/BackgroundImportBar';
import { SpotifyImportModal } from '../src/components/SpotifyImportModal';
import { AppUpdateModal } from '../src/components/AppUpdateModal';
import { PlayerDeck } from '../src/components/PlayerDeck';
import { BootSplash } from '../src/components/BootSplash';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { ToastHost } from '../src/components/ToastHost';
import { WebYouTubeBridge } from '../src/components/WebYouTubeBridge';
import { CollaborationClaimDialog } from '../src/components/CollaborationClaimDialog';
import { ClaimInviteDialog } from '../src/components/ClaimInviteDialog';
import { useCollaborationInvite } from '../src/store/collaborationInvite';
import { useSharedBlend } from '../src/store/sharedBlend';
import { isFeatureEnabled, useFeatureFlags } from '../src/store/featureFlags';
import { G } from '../src/theme/glass';
import { usePlayer } from '../src/store/player';
import { startNetworkMonitor, useNetwork } from '../src/store/network';
import { clearCachesOnVersionChange } from '../src/store/storageManager';
import { useUi } from '../src/store/ui';
import Constants from 'expo-constants';
import pkg from '../package.json';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { parseDeepLink } from '../src/api/deepLinks';
import { installGlobalErrorHandlers, logger } from '../src/utils/logger';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../src/api/supabase';
import { useLibrary } from '../src/store/library';
import { useListeningHistory } from '../src/store/listeningHistory';
import {
  clearLibrarySyncTimer,
  pullAndMergeLibrary,
  scheduleLibraryPush,
} from '../src/store/librarySync';
import LoginScreen from './login';

function WebOnlyNotice() {
  const [dismissed, setDismissed] = useState(false);
  const isHostedWeb =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('github.io');
  if (!isHostedWeb || dismissed) return null;
  return (
    <View style={s.webNotice}>
      <Text style={s.webNoticeText}>
        Web preview: Spotify playlist import, offline downloads, and media keys work only in the desktop or Android app.
      </Text>
      <Pressable onPress={() => setDismissed(true)} hitSlop={8}>
        <Text style={s.webNoticeClose}>✕</Text>
      </Pressable>
    </View>
  );
}

function OfflineBanner() {
  const isOffline = useNetwork((st) => st.isOffline);
  if (!isOffline) return null;
  return (
    <View testID="offline-banner" style={s.offlineBanner}>
      <Text style={s.offlineBannerText}>You're offline</Text>
    </View>
  );
}

/** Pure black fade behind the floating mini-player and pill navigation bar. */
function BottomChromeFade() {
  const insets = useSafeAreaInsets();
  const k = useScale();
  return (
    <LinearGradient
      pointerEvents="none"
      colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)', '#000000']}
      locations={[0, 0.55, 1]}
      style={[s.bottomFade, { bottom: -insets.bottom, height: (190 + insets.bottom) * k }]}
    />
  );
}

function Chrome({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const showChrome = pathname !== '/lyrics';
  return (
    <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: G.bg }]}>
      <OfflineBanner />
      <WebOnlyNotice />
      <View style={s.screen}>{children}</View>
      {showChrome && <BottomChromeFade />}
      {showChrome && <BackgroundImportBar />}
      <MiniPlayer aboveDock={showChrome} />
      {showChrome && <NavDock />}
      <SpotifyImportModal />
      <AppUpdateModal />
      <PlayerDeck />
      <CollaborationClaimDialog />
      <ClaimInviteDialog />
      {Platform.OS === 'web' && <WebYouTubeBridge />}
      <ToastHost />
    </View>
  );
}

export default function Layout() {
  const [booted, setBooted] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const themeMode = useUi((s) => s.themeMode);
  const systemScheme = useColorScheme();
  const isLight = themeMode === 'light' || (themeMode === 'system' && systemScheme === 'light');
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });

  useEffect(() => {
    installGlobalErrorHandlers();
    const appVersionKey = `${Constants.expoConfig?.version ?? pkg.version ?? '1.0.0'}+${Constants.nativeBuildVersion ?? '0'}`;
    const cacheClearPromise = clearCachesOnVersionChange(appVersionKey);
    const stopNetMonitor = startNetworkMonitor();
    const unsubNet = useNetwork.subscribe((st, prev) => {
      if (prev.isOffline && !st.isOffline) {
        const p = usePlayer.getState();
        if (p.error === 'No internet connection') {
          usePlayer.setState({ error: null });
        }
      }
    });
    logger.info('app', 'layout.mounted', { context: { platform: Platform.OS } });
    const applyTokensFromUrl = async (url: string | null) => {
      if (!url) return;
      const hashIdx = url.indexOf('#');
      if (hashIdx < 0) return;
      const params = new URLSearchParams(url.slice(hashIdx + 1));
      const access_token = params.get('access_token');
      const refresh_token = params.get('refresh_token');
      if (access_token && refresh_token) {
        await supabase.auth.setSession({ access_token, refresh_token });
      }
    };
    const handleAppDeepLink = async (url: string | null) => {
      if (!url) return;
      try {
        const target = parseDeepLink(url);
        if (!target) return;

        if (target.kind === 'jam') {
          router.push({ pathname: '/jam', params: { code: target.code } });
          return;
        }
        if (target.kind === 'blend_join') {
          void useSharedBlend.getState().openBlendClaim(target.code);
          return;
        }
        if (target.kind === 'artist') {
          router.push({ pathname: '/artist', params: { name: target.name } });
          return;
        }
        if (target.kind === 'album') {
          router.push({ pathname: '/album', params: { name: target.name } });
          return;
        }
        if (target.kind === 'collaboration_invite') {
          if (isFeatureEnabled(useFeatureFlags.getState().flags, 'playlist_collaboration_invite_enabled')) {
            useCollaborationInvite.getState().openClaimDialog({
              inviteToken: target.inviteToken,
              playlistId: target.playlistId,
              requestedPermission: target.requestedPermission,
              playlistName: target.playlistName,
              inviterName: target.inviterName,
            });
          }
          return;
        }

        const { id, title, artist } = target;
        const query = `${title} ${artist}`.trim();
        let resolved = null;
        if (query) {
          try {
            const results = await searchSongsWithFallback(query);
            resolved = results.find((s) => s.id === id) ?? results[0] ?? null;
          } catch {
            // fallback below
          }
        }
        const songToPlay = resolved ?? {
          id: id || `shared_${Date.now()}`,
          title: title || 'Shared Song',
          artist: artist || 'Punjabi Beats',
          album: 'Shared',
          duration: 0,
          artwork: '',
          streamUrl: '',
        };
        usePlayer.getState().playSong(songToPlay);
      } catch {
        // ignore malformed URLs
      }
    };
    const initAuth = async () => {
      await cacheClearPromise;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if (window.location.hash.includes('access_token=')) {
          await applyTokensFromUrl(window.location.href);
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
        await handleAppDeepLink(window.location.href);
      } else if (Platform.OS !== 'web') {
        const initialUrl = await Linking.getInitialURL();
        await applyTokensFromUrl(initialUrl);
        await handleAppDeepLink(initialUrl);
      }
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const cachedUser = sessionData.session?.user ?? null;
        setUser(cachedUser);
        setAuthChecked(true);
        if (cachedUser) {
          void supabase.auth.getUser().then(({ data, error }) => {
            if (data.user) {
              setUser(data.user);
            } else if (error && (error.status === 401 || error.status === 403)) {
              logger.warn('auth', 'session.rejected', { context: { status: error.status } });
              setUser(null);
            }
          }).catch((err) => {
            logger.warn('auth', 'user_refresh.failed', { error: err });
          });
        }
      } catch (err) {
        logger.warn('auth', 'init.failed', { error: err });
        setAuthChecked(true);
      }
    };
    initAuth();
    const linkSub = Platform.OS !== 'web'
      ? Linking.addEventListener('url', ({ url }) => {
          applyTokensFromUrl(url);
          handleAppDeepLink(url);
        })
      : null;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      logger.info('auth', 'state.changed', {
        context: { event, authenticated: Boolean(session?.user) },
      });
      setUser(session?.user ?? null);
      setAuthChecked(true);
    });
    return () => {
      stopNetMonitor();
      unsubNet();
      linkSub?.remove();
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const uid = user?.id;
    if (!uid) {
      clearLibrarySyncTimer();
      return;
    }
    void pullAndMergeLibrary(uid);
    const unsubLibrary = useLibrary.subscribe(() => {
      scheduleLibraryPush(uid);
    });
    const unsubHistory = useListeningHistory.subscribe(() => {
      scheduleLibraryPush(uid);
    });
    return () => {
      unsubLibrary();
      unsubHistory();
      clearLibrarySyncTimer();
    };
  }, [user?.id]);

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
      html.pb-light { filter: invert(0.93) hue-rotate(180deg); background-color: #ffffff; }
      html.pb-light img, html.pb-light video { filter: invert(1) hue-rotate(180deg); }
    `;
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.classList.toggle('pb-light', isLight);
  }, [isLight]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) return;
      const p = usePlayer.getState();
      if (!p.current) return;
      if (e.code === 'Space') {
        e.preventDefault();
        p.toggle();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        p.next();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        p.prev();
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        p.setVolume(Math.min(1, p.volume + 0.05));
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        p.setVolume(Math.max(0, p.volume - 0.05));
      }
    };
    const onMediaKey = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      const p = usePlayer.getState();
      if (!p.current) return;
      if (action === 'toggle') p.toggle();
      else if (action === 'next') p.next();
      else if (action === 'prev') p.prev();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pb-media-key', onMediaKey);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pb-media-key', onMediaKey);
    };
  }, []);

  if (!fontsLoaded || !authChecked) return null;
  if (!user && !Platform.isTV) {
    return (
      <SafeAreaProvider>
        <StatusBar style={isLight ? 'dark' : 'light'} />
        <LoginScreen />
      </SafeAreaProvider>
    );
  }
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <StatusBar style={isLight ? 'dark' : 'light'} />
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
          <Stack.Screen name="collaboration-story" options={{ orientation: 'portrait', animation: 'slide_from_bottom' }} />
        </Stack>
      </Chrome>
    </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  screen: { flex: 1 },
  bottomFade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  webNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  webNoticeText: { flex: 1, color: '#e4e4e7', fontSize: 12 },
  webNoticeClose: { color: '#a1a1aa', fontSize: 14, fontWeight: '700' },
  offlineBanner: {
    backgroundColor: 'rgba(255, 196, 106, 0.16)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 196, 106, 0.32)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignItems: 'center',
  },
  offlineBannerText: {
    color: '#FFE08A',
    fontSize: 12,
    fontWeight: '600',
  },
});
