import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { logger } from '../utils/logger';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    const message = error instanceof Error && error.message ? error.message : 'Unexpected error occurred.';
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logger.fatal('ui', 'error_boundary.caught', {
      context: { componentStack: errorInfo?.componentStack?.slice(0, 1500) },
      error,
    });
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    try {
      router.replace('/');
    } catch {
      // ignore navigation errors during recovery
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={s.root} testID="error-boundary-fallback">
        <View style={s.card}>
          <Text style={s.title}>Something went wrong</Text>
          <Text style={s.sub} numberOfLines={3}>
            {this.state.message}
          </Text>
          <Pressable onPress={this.handleReload} style={({ pressed }) => [s.btn, pressed && { opacity: 0.8 }]}>
            <Text style={s.btnText}>Reload app</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050805',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#161618',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontFamily: FONT_BOLD,
    fontSize: 19,
    color: '#FFFFFF',
  },
  sub: {
    fontFamily: FONT_MED,
    fontSize: 13.5,
    color: '#8E8E93',
    textAlign: 'center',
    lineHeight: 19,
  },
  btn: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
  },
  btnText: {
    fontFamily: FONT_SEMI,
    fontSize: 14,
    color: '#111111',
  },
});
