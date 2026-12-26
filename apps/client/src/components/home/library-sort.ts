import { useState } from 'react';
import type { AppShortcutRecord } from '@/lib/types';

export type LibrarySort = 'name' | 'recent';

const SORT_KEY = 'wisp:library-sort';

export function useLibrarySort() {
  const [sort, setSort] = useState<LibrarySort>(() => (localStorage.getItem(SORT_KEY) === 'recent' ? 'recent' : 'name'));
  const changeSort = (next: LibrarySort) => {
    localStorage.setItem(SORT_KEY, next);
    setSort(next);
  };
  return [sort, changeSort] as const;
}

export function compareShortcuts(sort: LibrarySort, locale: string) {
  const byName = (a: AppShortcutRecord, b: AppShortcutRecord) => a.name.localeCompare(b.name, locale);
  if (sort === 'name') {
    return byName;
  }
  return (a: AppShortcutRecord, b: AppShortcutRecord) => {
    const left = a.lastLaunchedAt ?? '';
    const right = b.lastLaunchedAt ?? '';
    return left === right ? byName(a, b) : left > right ? -1 : 1;
  };
}
