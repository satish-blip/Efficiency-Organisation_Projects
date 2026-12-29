/**
 * Encrypted sections of Sundial. Each feature makes one vault, with a master password, a recovery key
 * and a data key of its own:
 *
 *   export const loginsVault = createVault({ scope: 'logins', name: 'Passwords', tables: { logins: ['head', 'secret'] } });
 *   <LockGate vault={loginsVault}>…</LockGate>             (components/vault/LockGate.tsx)
 *   const sealed = await loginsVault.seal('logins', id, 'head', value);    with vault: loginsVault.id()
 *   const value = await loginsVault.open('logins', row, 'head');
 *
 * Rules for a vault's tables: add them to SEALED_TABLES in db/database.ts; `id` must be random and
 * say nothing; nothing private outside the sealed fields. Then backups, snapshots, the Sync Folder
 * and Undo only ever hold sealed records, and need no key.
 *
 * Two devices may each have made a vault for the same scope before they were synced. Both keyrings
 * then sit side by side, neither replaces the other, and `join` opens the second one with its own
 * master password, once.
 *
 * The data key lives in this module's memory only. It is gone after lock(), a reload, or some idle time.
 */
import type { KeyringRow, Sealed } from '@/types/vault';
import { db } from '@/db/database';
import { clearHistory } from '@/store/history';
import { createStore, useStore } from '@/store/createStore';
import { getSettings } from '@/store/settings';
import { nowISO } from '@/lib/utils';
import * as box from './crypto';
import { WrongSecret } from './crypto';

export { WrongSecret } from './crypto';

/** The record belongs to a vault that is not open. */
export class VaultClosed extends Error {
  constructor() {
    super('This vault is locked.');
    this.name = 'VaultClosed';
  }
}

export type LockReason = 'you' | 'idle' | null;
interface VaultState {
  /** The vault new records go into; null while locked. */
  current: string | null;
  /** Every vault that is open now. */
  open: readonly string[];
  /** Why it was last locked, to say so on the lock screen. */
  why: LockReason;
}

export interface VaultOptions {
  scope: string;
  /** The page's name, as in "Passwords is locked". */
  name: string;
  /** Tables sealed with this vault, with their sealed fields. */
  tables: Record<string, readonly string[]>;
}

export const lockMinutes = (): number => {
  const m = getSettings().vaultLockMinutes;
  return typeof m === 'number' && m >= 1 && m <= 60 ? m : 5;
};

/** Another site must not be able to show Sundial inside its own page and collect clicks. */
export const inFrame = (): boolean => {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
};
export const vaultUsable = (): boolean => box.vaultSupported() && !inFrame();

export type Vault = ReturnType<typeof createVault>;

export function createVault({ scope, name, tables }: VaultOptions) {
  const keys = new Map<string, CryptoKey>();
  const store = createStore<VaultState>({ current: null, open: [], why: null });
  /** Goes up at every lock, so work begun before it cannot open the vault again afterwards. */
  let era = 0;

  const keyrings = async (): Promise<KeyringRow[]> => (await db.keyring.where('scope').equals(scope).toArray()).filter(box.isKeyring).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const publish = (current: string) => store.set({ current, open: [...keys.keys()], why: null });

  /** Vaults joined to one that is open come along. */
  async function openLinks(rows: KeyringRow[], started: number): Promise<void> {
    for (let more = true; more; ) {
      more = false;
      for (const row of rows) {
        if (keys.has(row.id)) continue;
        for (const [id, key] of [...keys]) {
          const found = await box.openLinked(row, { id, key });
          if (era !== started) return;
          if (found) {
            keys.set(row.id, found);
            more = true;
            break;
          }
        }
      }
    }
  }

  async function opened(id: string, key: CryptoKey, rows: KeyringRow[], started: number): Promise<void> {
    if (era !== started) throw new VaultClosed();
    keys.set(id, key);
    await openLinks(rows, started);
    if (era !== started) throw new VaultClosed();
    startWatching();
    publish(id);
  }

  function lock(why: LockReason = 'you', tell = true): void {
    era++;
    stopWatching();
    const was = keys.size > 0;
    keys.clear();
    if (was) store.set({ current: null, open: [], why });
    if (tell && was) channel?.postMessage({ lock: scope });
  }

  /* Other tabs: locking one locks all. Keys are never sent. */
  const channel = typeof BroadcastChannel === 'undefined' || typeof window === 'undefined' ? null : new BroadcastChannel('orbit-vault');
  channel?.addEventListener('message', (e: MessageEvent<{ lock?: string }>) => e.data?.lock === scope && lock('you', false));

  /* Locking by itself: after some minutes without a key or click, and when the computer slept. */
  const TICK = 5_000;
  const SLEPT = 180_000;
  let timer: ReturnType<typeof setInterval> | undefined;
  let used = 0;
  let ticked = 0;
  const touch = () => {
    // The first key after a long pause must not count as use: check first.
    if (check()) used = Date.now();
  };
  /** False when it was time to lock. */
  const check = (): boolean => {
    const now = Date.now();
    if (now - used > lockMinutes() * 60_000 || now - ticked > SLEPT || now < used) {
      lock('idle');
      return false;
    }
    ticked = now;
    return true;
  };
  const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
  function startWatching(): void {
    stopWatching();
    used = ticked = Date.now();
    timer = setInterval(check, TICK);
    for (const e of EVENTS) window.addEventListener(e, touch, { capture: true, passive: true });
    document.addEventListener('visibilitychange', check);
  }
  function stopWatching(): void {
    clearInterval(timer);
    timer = undefined;
    for (const e of EVENTS) window.removeEventListener(e, touch, { capture: true });
    document.removeEventListener('visibilitychange', check);
  }

  const place = (vault: string, table: string, id: string, field: string) => {
    if (!tables[table]?.includes(field)) throw new Error(`${table}.${field} is not a sealed field of ${scope}`);
    return box.placeOf(vault, table, id, field);
  };
  const currentRow = async (): Promise<KeyringRow> => {
    const row = (await keyrings()).find((r) => r.id === store.get().current);
    if (!row) throw new VaultClosed();
    return row;
  };
  const sealUnsaved = (id: string, key: CryptoKey, code: string) => box.sealJson(key, box.placeOf(id, 'keyring', id, 'unsaved'), code);
  /** Write a changed keyring, unless another tab or a merge changed it while the slow part ran. */
  const replace = (before: KeyringRow, after: KeyringRow) =>
    db.transaction('rw', db.keyring, async () => {
      if ((await db.keyring.get(before.id))?.updatedAt !== before.updatedAt) throw new Error('The vault changed in the meantime. Please try again.');
      await db.keyring.put(after);
    });

  return {
    scope,
    name,
    tables,
    keyrings,
    use: <S,>(selector: (s: VaultState) => S): S => useStore(store, selector),
    isOpen: () => store.get().current !== null,
    /** The vault new records belong to: their `vault` field. */
    id: (): string => {
      const id = store.get().current;
      if (!id) throw new VaultClosed();
      return id;
    },
    canOpen: (row: { vault: string }) => keys.has(row.vault),

    /** Make the vault and open it. Returns the recovery key, which LockGate shows until keySaved(). */
    async create(password: string): Promise<string> {
      const started = era;
      const { row, key, recoveryKey } = await box.createKeyring(scope, password, nowISO());
      const unsaved = await sealUnsaved(row.id, key, recoveryKey);
      await db.transaction('rw', db.keyring, async () => {
        if ((await keyrings()).length) throw new Error('A vault was set up in another window. Unlock that one.');
        await db.keyring.add({ ...row, unsaved });
      });
      await opened(row.id, key, [row], started);
      return recoveryKey;
    },
    /** Open every vault this password fits. Throws WrongSecret when it fits none. */
    async unlock(password: string): Promise<void> {
      const started = era;
      const rows = await keyrings();
      const found: [string, CryptoKey][] = [];
      for (const row of rows) {
        try {
          found.push([row.id, await box.openKeyring(row, password)]);
        } catch (e) {
          if (!(e instanceof WrongSecret)) throw e;
        }
      }
      if (!found.length) throw new WrongSecret();
      if (era !== started) throw new VaultClosed();
      for (const [id, key] of found) keys.set(id, key);
      await opened(found[0][0], found[0][1], rows, started);
    },
    /** Forgotten master password: the recovery key opens the vault and sets a new one. */
    async recover(recoveryKey: string, next: string): Promise<void> {
      const started = era;
      const rows = await keyrings();
      let last: unknown = new WrongSecret();
      for (const row of rows) {
        try {
          const done = await box.resetPassword(row, recoveryKey, next, nowISO());
          await replace(row, done.row);
          return await opened(row.id, done.key, rows, started);
        } catch (e) {
          if (!(e instanceof WrongSecret)) throw e;
          last = e;
        }
      }
      throw last;
    },
    lock,

    async changePassword(current: string, next: string): Promise<void> {
      const row = await currentRow();
      await replace(row, await box.changePassword(row, current, next, nowISO()));
    },
    /** LockGate then shows the new key in place of the section, until keySaved(). */
    async changeRecoveryKey(password: string): Promise<string> {
      const row = await currentRow();
      const key = keys.get(row.id);
      if (!key) throw new VaultClosed();
      const done = await box.changeRecoveryKey(row, password, nowISO());
      await replace(row, { ...done.row, unsaved: await sealUnsaved(row.id, key, done.recoveryKey) });
      return done.recoveryKey;
    },
    /** The open vault's recovery key while nobody has said it is saved; `code` is null when it is, or cannot be read. */
    async keyToSave(): Promise<{ vault: string; code: string | null } | null> {
      const { current } = store.get();
      const key = current && keys.get(current);
      if (!key) return null;
      const row = await db.keyring.get(current);
      if (!row?.unsaved) return { vault: current, code: null };
      const code = await box.openJson<string>(key, box.placeOf(current, 'keyring', current, 'unsaved'), row.unsaved).catch(() => null);
      return { vault: current, code };
    },
    /** The person has saved the recovery key: forget it. */
    async keySaved(): Promise<void> {
      const { id } = await currentRow();
      await db.transaction('rw', db.keyring, async () => {
        const row = await db.keyring.get(id);
        if (!row?.unsaved) return;
        const { unsaved: _, ...rest } = row;
        await db.keyring.put({ ...rest, updatedAt: nowISO() });
      });
    },
    /** Throws WrongSecret unless this is the open vault's master password. */
    async confirm(password: string): Promise<void> {
      await box.openKeyring(await currentRow(), password);
    },
    /** Open another device's vault with its own master password; from then on it opens with this one. */
    async join(password: string): Promise<void> {
      const started = era;
      const to = store.get().current;
      const toKey = to && keys.get(to);
      if (!to || !toKey) throw new VaultClosed();
      const rows = await keyrings();
      let joined = false;
      for (const row of rows.filter((r) => !keys.has(r.id))) {
        try {
          const done = await box.linkKeyring(row, password, { id: to, key: toKey }, nowISO());
          await replace(row, done.row);
          if (era !== started) throw new VaultClosed();
          keys.set(row.id, done.key);
          joined = true;
        } catch (e) {
          if (!(e instanceof WrongSecret)) throw e;
        }
      }
      if (!joined) throw new WrongSecret();
      await openLinks(rows, started);
      if (era === started) publish(to);
    },
    /** Delete the vault and everything in it from this device. Ask first: Undo cannot bring it back. */
    async destroy(): Promise<void> {
      const names = Object.keys(tables);
      await db.transaction('rw', [db.keyring, ...names.map((t) => db.table(t))], async () => {
        await db.keyring.where('scope').equals(scope).delete();
        for (const t of names) await db.table(t).clear();
      });
      clearHistory();
      lock('you');
    },

    /** Encrypt one field of a record of the open vault. One AES call: no key is derived per record. */
    async seal(table: string, id: string, field: string, value: unknown): Promise<Sealed> {
      const { current } = store.get();
      const key = current && keys.get(current);
      if (!key) throw new VaultClosed();
      return box.sealJson(key, place(current, table, id, field), value);
    },
    /** Decrypt one field. Throws VaultClosed for a record of a vault that is not open. */
    async open<T>(table: string, row: { id: string; vault: string }, field: string): Promise<T> {
      const key = keys.get(row.vault);
      if (!key) throw new VaultClosed();
      return box.openJson<T>(key, place(row.vault, table, row.id, field), (row as unknown as Record<string, Sealed>)[field]);
    },
  };
}
