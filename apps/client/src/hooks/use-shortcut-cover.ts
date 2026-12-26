import { useState } from 'react';
import { pickShortcutIcon, steamArtUrl } from '@/lib/shortcut-icon';
import type { AppShortcutRecord } from '@/lib/types';
import { useUser } from '@/providers/auth-provider';

// Steam mints the portrait cover only once a store page goes live: unreleased
// titles need progressively smaller images to land on one that exists.
const STEAM_FALLBACKS = ['library_hero.jpg', 'header.jpg', 'capsule_main.jpg', 'capsule_231x87.jpg'];

export function useShortcutCover(shortcut: AppShortcutRecord, source: string) {
  const { region } = useUser();
  const [fallbackIndex, setFallbackIndex] = useState(-1);
  const fallback = source === 'steam' ? STEAM_FALLBACKS[fallbackIndex] : undefined;
  const url = fallbackIndex === -1 ? pickShortcutIcon(shortcut.iconUrls, region) : fallback ? steamArtUrl(shortcut.externalId, fallback) : null;
  return { url, onError: () => setFallbackIndex((index) => index + 1) };
}
