import { pb } from '@/lib/pb';

export async function setShortcutHidden(id: string, hidden: boolean): Promise<void> {
  await pb.send<{ ok: boolean }>(`/api/shortcuts/${id}`, { method: 'PATCH', body: { hidden } });
}

export async function setShortcutsHidden(ids: string[], hidden: boolean): Promise<void> {
  await Promise.all(ids.map((id) => setShortcutHidden(id, hidden)));
}
