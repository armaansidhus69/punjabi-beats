import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addSearchHistoryItem,
  MAX_SEARCH_HISTORY,
  removeSearchHistoryItem,
  type SearchHistoryItem,
} from '../../store/searchHistoryLogic.ts';

describe('searchHistoryLogic', () => {
  it('trims whitespace and ignores empty or whitespace-only queries without mutating input', () => {
    const initial: SearchHistoryItem[] = [{ query: 'Diljit', searchedAt: 100 }];
    const frozen = Object.freeze([...initial]);

    const empty = addSearchHistoryItem(frozen, '');
    assert.deepEqual(empty, initial);
    assert.notEqual(empty, initial);

    const spaces = addSearchHistoryItem(frozen, '   \t\n  ');
    assert.deepEqual(spaces, initial);

    const trimmed = addSearchHistoryItem(frozen, '  AP Dhillon  ', 200);
    assert.deepEqual(trimmed, [
      { query: 'AP Dhillon', searchedAt: 200 },
      { query: 'Diljit', searchedAt: 100 },
    ]);
    assert.equal(initial.length, 1);
  });

  it('deduplicates case-insensitively and moves latest query and casing to the top', () => {
    const initial: SearchHistoryItem[] = [
      { query: 'Karan Aujla', searchedAt: 300 },
      { query: 'Diljit', searchedAt: 200 },
      { query: 'Shubh', searchedAt: 100 },
    ];

    const updated = addSearchHistoryItem(initial, '  diljit  ', 500);
    assert.deepEqual(updated, [
      { query: 'diljit', searchedAt: 500 },
      { query: 'Karan Aujla', searchedAt: 300 },
      { query: 'Shubh', searchedAt: 100 },
    ]);
  });

  it('caps history at MAX_SEARCH_HISTORY (20) by default and supports custom limits', () => {
    assert.equal(MAX_SEARCH_HISTORY, 20);
    let items: SearchHistoryItem[] = [];
    for (let i = 1; i <= 25; i++) {
      items = addSearchHistoryItem(items, `Query ${i}`, i * 10);
    }
    assert.equal(items.length, 20);
    assert.equal(items[0].query, 'Query 25');
    assert.equal(items[19].query, 'Query 6');

    const customCapped = addSearchHistoryItem(items, 'Newest', 999, 3);
    assert.deepEqual(
      customCapped.map((entry) => entry.query),
      ['Newest', 'Query 25', 'Query 24'],
    );
  });

  it('preserves Gurmukhi Unicode queries without false collisions', () => {
    let items = addSearchHistoryItem([], 'ਦਿਲਜੀਤ ਦੋਸਾਂਝ', 100);
    items = addSearchHistoryItem(items, 'ਸਿੱਧੂ ਮੂਸੇਵਾਲਾ', 200);
    assert.deepEqual(
      items.map((entry) => entry.query),
      ['ਸਿੱਧੂ ਮੂਸੇਵਾਲਾ', 'ਦਿਲਜੀਤ ਦੋਸਾਂਝ'],
    );

    const deduped = addSearchHistoryItem(items, '  ਦਿਲਜੀਤ ਦੋਸਾਂਝ  ', 300);
    assert.deepEqual(deduped, [
      { query: 'ਦਿਲਜੀਤ ਦੋਸਾਂਝ', searchedAt: 300 },
      { query: 'ਸਿੱਧੂ ਮੂਸੇਵਾਲਾ', searchedAt: 200 },
    ]);
  });

  it('removeSearchHistoryItem removes matching entry case-insensitively without mutating input', () => {
    const initial: SearchHistoryItem[] = [
      { query: 'Diljit', searchedAt: 300 },
      { query: 'AP Dhillon', searchedAt: 200 },
      { query: 'Shubh', searchedAt: 100 },
    ];

    const removed = removeSearchHistoryItem(initial, '  ap dhillon ');
    assert.deepEqual(removed, [
      { query: 'Diljit', searchedAt: 300 },
      { query: 'Shubh', searchedAt: 100 },
    ]);
    assert.equal(initial.length, 3);

    const unchangedMissing = removeSearchHistoryItem(initial, 'Not Present');
    assert.deepEqual(unchangedMissing, initial);

    const unchangedEmpty = removeSearchHistoryItem(initial, '   ');
    assert.deepEqual(unchangedEmpty, initial);
  });
});
