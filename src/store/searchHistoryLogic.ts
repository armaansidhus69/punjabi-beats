export interface SearchHistoryItem {
  query: string;
  searchedAt: number;
}

export const MAX_SEARCH_HISTORY = 20;

export function addSearchHistoryItem(
  items: readonly SearchHistoryItem[],
  rawQuery: string,
  now = Date.now(),
  limit = MAX_SEARCH_HISTORY,
): SearchHistoryItem[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [...items];
  const normalized = trimmed.toLowerCase();
  const deduped = items.filter((item) => item.query.trim().toLowerCase() !== normalized);
  const maxItems = Math.max(0, Math.floor(limit));
  return [{ query: trimmed, searchedAt: now }, ...deduped].slice(0, maxItems);
}

export function removeSearchHistoryItem(
  items: readonly SearchHistoryItem[],
  query: string,
): SearchHistoryItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...items];
  return items.filter((item) => item.query.trim().toLowerCase() !== normalized);
}
