import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import type { User } from '@supabase/supabase-js';
import { supabase, SUPABASE_ANON_KEY } from '../src/api/supabase';

export default function LoginScreen({ onContinueGuest }: { onContinueGuest?: () => void } = {}) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleGoogleLogin = async () => {
    setError(null);
    if (!SUPABASE_ANON_KEY) {
      setError('Missing SUPABASE_ANON_KEY in src/api/supabase.ts (or EXPO_PUBLIC_SUPABASE_ANON_KEY).');
      return;
    }
    setLoading(true);
    const isElectronLocal =
      Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hostname === '127.0.0.1';
    const isGitHubPages =
      Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
    const redirectTo =
      Platform.OS !== 'web'
        ? Linking.createURL('auth/callback')
        : isElectronLocal
          ? `${window.location.origin}/auth/callback`
          : isGitHubPages
            ? `${window.location.origin}/punjabi-beats/app/`
            : typeof window !== 'undefined'
              ? `${window.location.origin}${window.location.pathname}`
              : undefined;
    const { data, error: authError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: redirectTo ? { redirectTo, skipBrowserRedirect: Platform.OS !== 'web' || isElectronLocal } : undefined,
    });
    if (authError) {
      setError(authError.message);
    } else if (data?.url) {
      if (Platform.OS !== 'web') await Linking.openURL(data.url);
      else if (isElectronLocal) window.open(data.url, '_blank');
    }
    setLoading(false);
  };

  const handleSignOut = async () => {
    setLoading(true);
    await supabase.auth.signOut();
    setUser(null);
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <Pressable style={styles.backBtn} onPress={() => router.back()}>
        <Text style={styles.backText}>{'< Back'}</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.kicker}>PUNJABI BEATS</Text>
        <Text style={styles.title}>{user ? 'Account' : 'Sign in'}</Text>
        <Text style={styles.subtitle}>
          {user
            ? `Signed in as ${user.email ?? user.user_metadata?.full_name ?? 'User'}`
            : 'Continue with your Google account to sync and jam with friends.'}
        </Text>

        {loading ? (
          <ActivityIndicator color="#fff" style={{ marginVertical: 20 }} />
        ) : user ? (
          <Pressable style={styles.secondaryBtn} onPress={handleSignOut}>
            <Text style={styles.secondaryBtnText}>Sign out</Text>
          </Pressable>
        ) : (
          <>
            <Pressable style={styles.primaryBtn} onPress={handleGoogleLogin}>
              <Text style={styles.primaryBtnText}>Continue with Google</Text>
            </Pressable>
            {onContinueGuest && (
              <Pressable
                testID="login-continue-guest"
                style={[styles.secondaryBtn, { marginTop: 10 }]}
                onPress={onContinueGuest}
              >
                <Text style={styles.secondaryBtnText}>Continue without signing in</Text>
              </Pressable>
            )}
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09090b',
    padding: 20,
    justifyContent: 'center',
  },
  backBtn: {
    position: 'absolute',
    top: 20,
    left: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#18181b',
  },
  backText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#121215',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  kicker: {
    color: '#a1a1aa',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  title: {
    color: '#fff',
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 8,
  },
  subtitle: {
    color: '#a1a1aa',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 24,
  },
  primaryBtn: {
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#09090b',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: '#27272a',
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  error: {
    color: '#ef4444',
    fontSize: 13,
    marginTop: 14,
    lineHeight: 18,
  },
});
