import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';

export default function AuthCallback() {
  useEffect(() => {
    const t = setTimeout(() => {
      router.replace('/');
    }, 150);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#050805', alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color="#FFFFFF" />
    </View>
  );
}
