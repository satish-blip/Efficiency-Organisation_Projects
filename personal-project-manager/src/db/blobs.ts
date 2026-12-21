/**
 * Out-of-line binary/media blob storage (Dexie v3 `blobs` table).
 *
 * Keeps pasted note images and task attachments out of `tasks` and `notes` rows so
 * full-table live queries stay small and fast even after years of use.
 */
import { db } from './database';
import type { StoredBlob } from '@/types/models';
import { nowISO, uid } from '@/lib/utils';

export const BLOB_SCHEME = 'orbit-blob://';
const MAX_CACHE = 40;
const cache = new Map<string, string>();

function remember(id: string, dataUrl: string): string {
  if (cache.has(id)) cache.delete(id);
  cache.set(id, dataUrl);
  if (cache.size > MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return dataUrl;
}

export function isBlobRef(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.startsWith(BLOB_SCHEME);
}

export function blobIdFromRef(ref: string): string | null {
  return isBlobRef(ref) ? ref.slice(BLOB_SCHEME.length) : null;
}

/** Store a data URL in IndexedDB `blobs` and return its `orbit-blob://<id>` reference. */
export async function saveBlob(dataUrl: string, mime: string, size: number): Promise<string> {
  const id = uid();
  const row: StoredBlob = { id, mime: mime || 'application/octet-stream', size, data: dataUrl, createdAt: nowISO() };
  await db.blobs.put(row);
  remember(id, dataUrl);
  return `${BLOB_SCHEME}${id}`;
}

export async function getBlob(id: string): Promise<StoredBlob | undefined> {
  return db.blobs.get(id);
}

/** Resolve an `orbit-blob://<id>` reference to its data URL (cached in memory). */
export async function resolveBlobUrl(ref: string): Promise<string | null> {
  const id = blobIdFromRef(ref);
  if (!id) return null;
  const hit = cache.get(id);
  if (hit) return hit;
  const row = await db.blobs.get(id);
  return row ? remember(id, row.data) : null;
}
