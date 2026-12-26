/** Where the standalone app keeps its flowcharts: this browser's local storage, one entry each. */
import { useSyncExternalStore } from 'react';
import { cleanFlow, fromLegacy, isLegacy, type Flow } from '@/studio';

const PREFIX = 'flow-studio:flow:';
const MOVED = 'flow-studio:old-diagrams';
const EXAMPLES_AT = '2026-12-22T00:00:00.000Z';

let flows: Flow[] | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
const newestFirst = (list: Flow[]) => list.sort((a, b) => b.meta.updatedAt.localeCompare(a.meta.updatedAt));

function read(): Flow[] {
  const out: Flow[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!key.startsWith(PREFIX)) continue;
    try {
      out.push(cleanFlow(JSON.parse(localStorage.getItem(key)!)));
    } catch {
      /* not readable: left where it is */
    }
  }
  return newestFirst(out);
}

/** Diagrams made in Actuarial Flow Studio, from its own database. Brought over once; the originals stay. */
async function oldDiagrams(): Promise<Flow[]> {
  const known = await indexedDB.databases?.().catch(() => []);
  if (known && !known.some((d) => d.name === 'ActuarialFlowStudioDB')) return [];
  const rows = await new Promise<unknown[]>((done) => {
    const req = indexedDB.open('ActuarialFlowStudioDB');
    // It did not exist after all: do not leave an empty one behind.
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = () => done([]);
    req.onsuccess = () => {
      const all = req.result.objectStoreNames.contains('diagrams') ? req.result.transaction('diagrams').objectStore('diagrams').getAll() : null;
      const end = (list: unknown[]) => {
        req.result.close();
        done(list);
      };
      if (!all) return end([]);
      all.onsuccess = () => end(all.result);
      all.onerror = () => end([]);
    };
  });
  // That app stored its examples too, all with one fixed date. Those never changed stay behind.
  return (rows as Record<string, unknown>[]).filter((r) => isLegacy(r) && !(r.isTemplate === true && r.updatedAt === EXAMPLES_AT)).map(fromLegacy);
}

export async function start(): Promise<void> {
  try {
    flows = read();
  } catch {
    flows = [];
  }
  tell();
  window.addEventListener('storage', (e) => {
    if (e.key && !e.key.startsWith(PREFIX)) return;
    flows = read();
    tell();
  });
  try {
    if (localStorage.getItem(MOVED)) return;
    for (const f of await oldDiagrams()) if (!flows.some((x) => x.meta.id === f.meta.id)) await repo.save(f);
    localStorage.setItem(MOVED, '1');
  } catch {
    /* tried again next time */
  }
}

export const repo = {
  /** Throws when the browser's storage is full or blocked; the editor then says it is not saved. */
  save: async (f: Flow): Promise<void> => {
    try {
      localStorage.setItem(PREFIX + f.meta.id, JSON.stringify(f));
    } catch {
      throw new Error('This browser has no room left. Export the flowchart, or delete some versions.');
    }
    flows = newestFirst([f, ...(flows ?? []).filter((x) => x.meta.id !== f.meta.id)]);
    tell();
  },
  remove: async (f: Flow): Promise<void> => {
    const { id } = f.meta;
    localStorage.removeItem(PREFIX + id);
    flows = (flows ?? []).filter((x) => x.meta.id !== id);
    tell();
  },
};

export const useFlows = (): Flow[] | null =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => flows,
  );
