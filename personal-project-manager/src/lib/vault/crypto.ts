/**
 * The locks behind Sundial's vaults. Pure functions: nothing here touches the page or the database.
 *
 *  - Every vault has a random 256-bit data key. Records are sealed with it using AES-256-GCM, a fresh
 *    random nonce each time, and the record's place (vault, table, id, field) bound in, so a sealed
 *    text cannot be moved to another record.
 *  - The data key is stored only in locked form: once under the master password (stretched with
 *    Argon2id, which is slow and needs 64 MB of memory for every guess) and once under the recovery key.
 *  - Changing the master password locks the same data key again, so no record has to be rewritten.
 *  - The working copy of the data key is a non-extractable CryptoKey: page code can use it, never read it.
 */
import { argon2idAsync } from '@noble/hashes/argon2.js';
import type { KeyringRow, Sealed, VaultKdf } from '@/types/vault';

const subtle = () => crypto.subtle;
const utf8 = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

/** Above OWASP's minimum (19 MiB, 2 passes): 64 MiB, 3 passes. */
export const KDF = { m: 65_536, t: 3, p: 1 } as const;
/** A vault from a backup or a synced file may ask for anything: refuse what is weak, or would freeze the app. */
const kdfAllowed = (k: VaultKdf): boolean =>
  k?.name === 'argon2id' && Number.isInteger(k.m) && Number.isInteger(k.t) && Number.isInteger(k.p) &&
  k.m >= 19_456 && k.m <= 262_144 && k.t >= 1 && k.t <= 10 && k.p >= 1 && k.p <= 4 && k.m * k.t >= 38_912 && typeof k.salt === 'string';

/** The password or recovery key does not open this vault. */
export class WrongSecret extends Error {
  constructor(message = 'That does not open this vault.') {
    super(message);
    this.name = 'WrongSecret';
  }
}

export const vaultSupported = (): boolean => typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.getRandomValues === 'function';

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(text: string): Bytes {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

/* ------------------------------------------------------------------------------- Sealing */

const aesKey = (raw: Bytes): Promise<CryptoKey> => subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

async function sealBytes(key: CryptoKey, context: string, plain: Bytes): Promise<Sealed> {
  const iv = randomBytes(12);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(context) }, key, plain);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}
async function openBytes(key: CryptoKey, context: string, sealed: Sealed): Promise<Bytes> {
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(sealed.iv), additionalData: utf8.encode(context) }, key, fromBase64(sealed.data)));
}

/** Sealed text is padded to a multiple of this, so its length does not give away how long a password is. */
const BLOCK = 256;

/** One AES call per record: fine for tens of thousands of them. */
export function sealJson(key: CryptoKey, context: string, value: unknown): Promise<Sealed> {
  const text = utf8.encode(JSON.stringify(value));
  // Spaces after JSON are ignored when it is read back.
  const padded = new Uint8Array(Math.ceil((text.length + 1) / BLOCK) * BLOCK).fill(32);
  padded.set(text);
  return sealBytes(key, context, padded);
}
/** Throws when the key is wrong, or the sealed text was changed or belongs to another record. */
export async function openJson<T>(key: CryptoKey, context: string, sealed: Sealed): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await openBytes(key, context, sealed))) as T;
}

/** Where a sealed field lives. `updatedAt` is left out on purpose: Undo gives a restored record a new one. */
export const placeOf = (vault: string, table: string, id: string, field: string): string => JSON.stringify(['sundial-vault', 1, vault, table, id, field]);

/* ------------------------------------------------------------------------ Recovery key */

/** No I, L, O or U, so it can be copied by hand. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RECOVERY_LENGTH = 28;

/** 140 random bits, written as seven groups of four. */
export function newRecoveryKey(): string {
  const chars = Array.from(randomBytes(RECOVERY_LENGTH), (b) => LETTERS[b & 31]);
  return Array.from({ length: RECOVERY_LENGTH / 4 }, (_, i) => chars.slice(i * 4, i * 4 + 4).join('')).join('-');
}
/** What was typed, with spaces, dashes and look-alike letters sorted out; null when it cannot be a recovery key. */
export function readRecoveryKey(typed: string): string | null {
  const s = typed.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === RECOVERY_LENGTH && [...s].every((c) => LETTERS.includes(c)) ? s : null;
}

/* --------------------------------------------------------------------------- Keyrings */

type Header = Pick<KeyringRow, 'id' | 'scope' | 'v'>;
const slotPlace = (r: Header, slot: string, kdf?: VaultKdf): string =>
  JSON.stringify(['sundial-keyring', r.v, r.id, r.scope, slot, ...(kdf ? [kdf.name, kdf.m, kdf.t, kdf.p, kdf.salt] : [])]);

/** Slow on purpose. Gives the page a moment to draw every 20 ms or so. */
async function passwordKey(password: string, kdf: VaultKdf): Promise<CryptoKey> {
  const raw = await argon2idAsync(utf8.encode(password.normalize('NFKC')), fromBase64(kdf.salt), { m: kdf.m, t: kdf.t, p: kdf.p, dkLen: 32, asyncTick: 20 });
  const key = await aesKey(raw as Bytes);
  raw.fill(0);
  return key;
}

/** The recovery key is random already, so it needs no slow stretching. */
async function recoveryKeyOf(code: string, vaultId: string): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', utf8.encode(code), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(vaultId), info: utf8.encode('sundial-vault recovery') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function lockWithPassword(row: Header, raw: Bytes, password: string): Promise<Pick<KeyringRow, 'kdf' | 'password'>> {
  const kdf: VaultKdf = { name: 'argon2id', ...KDF, salt: toBase64(randomBytes(16)) };
  return { kdf, password: await sealBytes(await passwordKey(password, kdf), slotPlace(row, 'password', kdf), raw) };
}
const lockWithRecovery = async (row: Header, raw: Bytes, code: string): Promise<Sealed> => sealBytes(await recoveryKeyOf(readRecoveryKey(code)!, row.id), slotPlace(row, 'recovery'), raw);

/** The raw data key. Callers wipe it as soon as they are done. */
async function rawFromPassword(row: KeyringRow, password: string): Promise<Bytes> {
  if (!kdfAllowed(row.kdf)) throw new Error('This vault was locked in a way Sundial does not know.');
  const key = await passwordKey(password, row.kdf);
  try {
    return await openBytes(key, slotPlace(row, 'password', row.kdf), row.password);
  } catch {
    throw new WrongSecret();
  }
}
async function rawFromRecovery(row: KeyringRow, typed: string): Promise<Bytes> {
  const code = readRecoveryKey(typed);
  if (!code) throw new WrongSecret('A recovery key has 28 letters and numbers.');
  try {
    return await openBytes(await recoveryKeyOf(code, row.id), slotPlace(row, 'recovery'), row.recovery);
  } catch {
    throw new WrongSecret();
  }
}

async function using<T>(raw: Bytes, work: (raw: Bytes) => Promise<T>): Promise<T> {
  try {
    return await work(raw);
  } finally {
    raw.fill(0);
  }
}

export interface NewVault {
  row: KeyringRow;
  key: CryptoKey;
  /** Shown once, never stored. */
  recoveryKey: string;
}

export function createKeyring(scope: string, password: string, now: string): Promise<NewVault> {
  const head: Header = { id: toBase64(randomBytes(15)).replace(/\+/g, '-').replace(/\//g, '_'), scope, v: 1 };
  const recoveryKey = newRecoveryKey();
  return using(randomBytes(32), async (raw) => ({
    row: { ...head, createdAt: now, updatedAt: now, ...(await lockWithPassword(head, raw, password)), recovery: await lockWithRecovery(head, raw, recoveryKey) },
    key: await aesKey(raw),
    recoveryKey,
  }));
}

export const openKeyring = async (row: KeyringRow, password: string): Promise<CryptoKey> => using(await rawFromPassword(row, password), aesKey);

/** A new master password. The old one stops working on this copy of the vault. */
export const changePassword = async (row: KeyringRow, current: string, next: string, now: string): Promise<KeyringRow> =>
  using(await rawFromPassword(row, current), async (raw) => ({ ...row, updatedAt: now, ...(await lockWithPassword(row, raw, next)) }));

/** A forgotten master password: the recovery key sets a new one. */
export const resetPassword = async (row: KeyringRow, recovery: string, next: string, now: string): Promise<{ row: KeyringRow; key: CryptoKey }> =>
  using(await rawFromRecovery(row, recovery), async (raw) => ({ row: { ...row, updatedAt: now, ...(await lockWithPassword(row, raw, next)) }, key: await aesKey(raw) }));

/** A new recovery key. The old one stops working on this copy of the vault. */
export const changeRecoveryKey = async (row: KeyringRow, password: string, now: string): Promise<{ row: KeyringRow; recoveryKey: string }> =>
  using(await rawFromPassword(row, password), async (raw) => {
    const recoveryKey = newRecoveryKey();
    return { row: { ...row, updatedAt: now, recovery: await lockWithRecovery(row, raw, recoveryKey) }, recoveryKey };
  });

/** Lock `row`'s data key under another open vault's key as well, so that one opens both from now on. */
export const linkKeyring = async (row: KeyringRow, password: string, to: { id: string; key: CryptoKey }, now: string): Promise<{ row: KeyringRow; key: CryptoKey }> =>
  using(await rawFromPassword(row, password), async (raw) => ({
    row: { ...row, updatedAt: now, linked: { ...row.linked, [to.id]: await sealBytes(to.key, slotPlace(row, `linked:${to.id}`), raw) } },
    key: await aesKey(raw),
  }));
export async function openLinked(row: KeyringRow, from: { id: string; key: CryptoKey }): Promise<CryptoKey | null> {
  const sealed = row.linked?.[from.id];
  if (!sealed) return null;
  try {
    return await using(await openBytes(from.key, slotPlace(row, `linked:${from.id}`), sealed), aesKey);
  } catch {
    return null;
  }
}

const isSealed = (x: unknown): x is Sealed => typeof x === 'object' && x !== null && typeof (x as Sealed).iv === 'string' && typeof (x as Sealed).data === 'string';
/** A keyring read from the database, which a backup or a synced file may have filled. */
export function isKeyring(x: unknown): x is KeyringRow {
  const r = x as KeyringRow;
  return !!r && typeof r === 'object' && typeof r.id === 'string' && typeof r.scope === 'string' && r.v === 1 && typeof r.updatedAt === 'string' && typeof r.createdAt === 'string' && isSealed(r.password) && isSealed(r.recovery) && kdfAllowed(r.kdf);
}
