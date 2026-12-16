import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  addSearchHistoryItem,
  MAX_SEARCH_HISTORY,
  removeSearchHistoryItem,
  type SearchHistoryItem,
} from './searchHistoryLogic';

export { MAX_SEARCH_HISTORY, type SearchHistoryItem };

interface SearchHistoryState {
  history: SearchHistoryItem[];
  addQuery: (query: string) => void;
  removeQuery: (query: string) => void;
  clearHistory: () => void;
}

export const useSearchHistory = create<SearchHistoryState>()(
  persist(
    (set) => ({
      history: [],
      addQuery: (query) =>
        set((state) => ({
          history: addSearchHistoryItem(state.history, query),
        })),
      removeQuery: (query) =>
        set((state) => ({
          history: removeSearchHistoryItem(state.history, query),
        })),
      clearHistory: () => set({ history: [] }),
    }),
    {
      name: 'pb-search-history',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
