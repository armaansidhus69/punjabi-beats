import { useEffect } from 'react';
import { router } from 'expo-router';

export default function MissingRoute() {
  useEffect(() => {
    router.replace('/');
  }, []);
  return null;
}
