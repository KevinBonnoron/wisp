import { coalesce, eq, useLiveQuery } from '@tanstack/react-db';
import { appShortcutsCollection, shortcutPreferencesCollection } from '@/collections';

export function useLibraryShortcuts() {
  return useLiveQuery((q) =>
    q
      .from({ shortcut: appShortcutsCollection })
      .leftJoin({ preference: shortcutPreferencesCollection }, ({ shortcut, preference }) => eq(shortcut.id, preference.shortcut))
      .select(({ shortcut, preference }) => ({
        ...shortcut,
        hidden: coalesce(preference.hidden, false),
        lastLaunchedAt: preference.lastLaunchedAt,
      })),
  );
}
