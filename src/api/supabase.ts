import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const SUPABASE_URL = 'https://zlokwrnztnxwxkwdyeak.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpsb2t3cm56dG54d3hrd2R5ZWFrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NzkyMDQsImV4cCI6MjExMzA1NTIwNH0.rqP1M3eTCddByUxCr1WyGKCCj6nLgsWn_dNjq51HBqs';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
  },
});
