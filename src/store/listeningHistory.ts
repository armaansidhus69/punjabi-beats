import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { nonBlockingStorage } from './asyncPersistStorage';
import type { PlayEvent } from './listeningHistoryLogic';

export type { PlayEvent };

const MAX_HISTORY_EVENTS = 2000;

interface ListeningHistoryState {
  events: PlayEvent[];
  recordPlay: (event: PlayEvent) => void;
  updatePlayDuration: (id: string, playedSec: number) => void;
  clearHistory: () => void;
}

export const useListeningHistory = create<ListeningHistoryState>()(
  persist(
    (set, get) => ({
      events: [],

      recordPlay: (event) => {
        const next = [event, ...get().events].slice(0, MAX_HISTORY_EVENTS);
        set({ events: next });
      },

      updatePlayDuration: (id, playedSec) => {
        const events = get().events;
        const idx = events.findIndex((e) => e.id === id);
        if (idx < 0) return;
        const copy = [...events];
        copy[idx] = { ...copy[idx], playedSec };
        set({ events: copy });
      },

      clearHistory: () => set({ events: [] }),
    }),
    {
      name: 'pb-listening-history-v1',
      storage: createJSONStorage(() => nonBlockingStorage),
      partialize: (st) => ({ events: st.events }),
    },
  ),
);
