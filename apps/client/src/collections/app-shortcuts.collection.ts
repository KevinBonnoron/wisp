import { createCollection } from '@tanstack/db';
import { pocketbaseCollectionOptions } from 'pocketbase-db-collection';
import { pb } from '@/lib/pb';
import type { LibraryShortcutRecord } from '@/lib/types';

export const appShortcutsCollection = createCollection(
  pocketbaseCollectionOptions<LibraryShortcutRecord>({
    id: 'app_shortcuts',
    recordService: pb.collection<LibraryShortcutRecord>('app_shortcuts'),
    options: { sort: 'name' },
  }),
);
