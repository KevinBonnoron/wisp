import { createCollection } from '@tanstack/db';
import { pocketbaseCollectionOptions } from 'pocketbase-db-collection';
import { pb } from '@/lib/pb';
import type { ShortcutPreferenceRecord } from '@/lib/types';

export const shortcutPreferencesCollection = createCollection(
  pocketbaseCollectionOptions<ShortcutPreferenceRecord>({
    id: 'shortcut_preferences',
    recordService: pb.collection<ShortcutPreferenceRecord>('shortcut_preferences'),
  }),
);
