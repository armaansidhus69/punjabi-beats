import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Song } from '../api/saavn';
import { nonBlockingStorage } from './asyncPersistStorage';
import { logger } from '../utils/logger';

export const BLEND_BASE_URL = 'https://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/blend';

export interface BlendSong extends Song {
  addedBy?: string;
  addedAt?: number;
}

export interface SharedBlend {
  code: string;
  name: string;
  owner?: string;
  members: string[];
  songs: BlendSong[];
  updatedAt: number;
}

export interface PendingBlendClaim {
  code: string;
  blend?: SharedBlend;
  loading?: boolean;
  error?: string;
}

interface SharedBlendState {
  blends: SharedBlend[];
  myName: string;
  pendingBlendClaim: PendingBlendClaim | null;
  setMyName: (name: string) => void;
  createSharedBlend: (name: string, member: string, songs: Song[]) => Promise<SharedBlend>;
  joinSharedBlend: (code: string, member: string) => Promise<SharedBlend>;
  previewSharedBlend: (code: string) => Promise<SharedBlend | null>;
  openBlendClaim: (code: string) => Promise<void>;
  closeBlendClaim: () => void;
  refreshSharedBlend: (code: string) => Promise<SharedBlend | null>;
  addSongToSharedBlend: (code: string, song: Song, member?: string) => Promise<SharedBlend>;
  removeSongFromSharedBlend: (code: string, songId: string) => Promise<SharedBlend>;
  leaveSharedBlend: (code: string) => void;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BLEND_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function upsertLocalBlend(list: SharedBlend[], blend: SharedBlend): SharedBlend[] {
  const idx = list.findIndex((b) => b.code === blend.code);
  if (idx < 0) return [blend, ...list];
  const next = [...list];
  next[idx] = blend;
  return next;
}

export const useSharedBlend = create<SharedBlendState>()(
  persist(
    (set, get) => ({
      blends: [],
      myName: 'Me',
      pendingBlendClaim: null,

      setMyName: (myName) => set({ myName }),

      createSharedBlend: async (name, member, songs) => {
        const cleanMember = member.trim() || get().myName || 'Friend 1';
        set({ myName: cleanMember });
        const { blend } = await postJson<{ blend: SharedBlend }>('/create', {
          name: name.trim() || 'Friends Blend',
          member: cleanMember,
          songs,
        });
        set({ blends: upsertLocalBlend(get().blends, blend) });
        return blend;
      },

      joinSharedBlend: async (code, member) => {
        const cleanCode = code.trim().toUpperCase();
        const cleanMember = member.trim() || get().myName || 'Friend 2';
        set({ myName: cleanMember });
        const { blend } = await postJson<{ blend: SharedBlend }>('/join', {
          code: cleanCode,
          member: cleanMember,
        });
        set({ blends: upsertLocalBlend(get().blends, blend) });
        return blend;
      },

      previewSharedBlend: async (code) => {
        const cleanCode = code.trim().toUpperCase();
        if (!cleanCode) return null;
        try {
          const res = await fetch(`${BLEND_BASE_URL}/get?code=${encodeURIComponent(cleanCode)}`);
          if (!res.ok) return null;
          const { blend } = (await res.json()) as { blend?: SharedBlend };
          return blend ?? null;
        } catch (err) {
          logger.warn('blend', 'preview.failed', { context: { code: cleanCode }, error: err });
          return null;
        }
      },

      openBlendClaim: async (code) => {
        const cleanCode = code.trim().toUpperCase();
        if (!cleanCode) return;
        set({ pendingBlendClaim: { code: cleanCode, loading: true } });
        const blend = await get().previewSharedBlend(cleanCode);
        const current = get().pendingBlendClaim;
        if (!current || current.code !== cleanCode) return;
        if (!blend) {
          set({
            pendingBlendClaim: {
              code: cleanCode,
              loading: false,
              error: 'Blend not found or could not be loaded.',
            },
          });
          return;
        }
        set({ pendingBlendClaim: { code: cleanCode, blend, loading: false } });
      },

      closeBlendClaim: () => set({ pendingBlendClaim: null }),

      refreshSharedBlend: async (code) => {
        const cleanCode = code.trim().toUpperCase();
        if (!cleanCode) return null;
        try {
          const res = await fetch(`${BLEND_BASE_URL}/get?code=${encodeURIComponent(cleanCode)}`);
          if (!res.ok) return null;
          const { blend } = (await res.json()) as { blend?: SharedBlend };
          if (!blend) return null;
          set({ blends: upsertLocalBlend(get().blends, blend) });
          return blend;
        } catch (err) {
          logger.warn('blend', 'refresh.failed', { context: { code: cleanCode }, error: err });
          return null;
        }
      },

      addSongToSharedBlend: async (code, song, member) => {
        const cleanCode = code.trim().toUpperCase();
        const addedBy = member?.trim() || get().myName || 'Friend';
        const { blend } = await postJson<{ blend: SharedBlend }>('/add', {
          code: cleanCode,
          song,
          addedBy,
        });
        set({ blends: upsertLocalBlend(get().blends, blend) });
        return blend;
      },

      removeSongFromSharedBlend: async (code, songId) => {
        const cleanCode = code.trim().toUpperCase();
        const { blend } = await postJson<{ blend: SharedBlend }>('/remove', {
          code: cleanCode,
          songId,
        });
        set({ blends: upsertLocalBlend(get().blends, blend) });
        return blend;
      },

      leaveSharedBlend: (code) => {
        set({ blends: get().blends.filter((b) => b.code !== code) });
      },
    }),
    {
      name: 'pb-shared-blends-v1',
      storage: createJSONStorage(() => nonBlockingStorage),
      partialize: (s) => ({ blends: s.blends, myName: s.myName }),
    },
  ),
);
