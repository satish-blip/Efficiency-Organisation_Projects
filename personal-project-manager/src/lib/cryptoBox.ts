/**
 * Passphrase encryption for files in the Sync Folder, with the browser's own Web Crypto:
 * PBKDF2-SHA-256 (600,000 rounds, random salt) turns the passphrase into an AES-256 key, and
 * AES-GCM seals the file with a fresh random nonce. GCM also detects any change to the file.
 * The passphrase itself is never stored or written anywhere, so a forgotten one cannot be recovered.
 */

export const KDF_ROUNDS = 600_000;
/** A file claiming more rounds than this is refused rather than freezing the app. */
const MAX_ROUNDS = 5_000_000;
const MIN_ROUNDS = 100_000;
export const MIN_PASSPHRASE = 8;

export interface SealedFile {
  app: 'orbit';
  sealed: 1;
  /** Readable without the passphrase, but protected against changes. */
  savedAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  iv: string;
  data: string;
}

export class WrongPassphrase extends Error {
  constructor() {
    super('The passphrase does not open this file.');
    this.name = 'WrongPassphrase';
  }
}

export const cryptoAvailable = (): boolean => typeof crypto !== 'undefined' && !!crypto.subtle;

export function isSealedFile(x: unknown): x is SealedFile {
  const f = x as SealedFile;
  return !!f && typeof f === 'object' && f.app === 'orbit' && f.sealed === 1 && typeof f.data === 'string' && typeof f.iv === 'string' && typeof f.kdf?.salt === 'string';
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  // In chunks: spreading a large file into one call overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** The passphrase as a key that can derive others but can never be read back out. */
export function passphraseKey(passphrase: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
}

/** Deriving is slow on purpose, so each derived key is kept in memory for as long as its passphrase key. */
const derived = new WeakMap<CryptoKey, Map<string, Promise<CryptoKey>>>();
const ownSalt = new WeakMap<CryptoKey, string>();

function aesKey(base: CryptoKey, salt: string, iterations: number): Promise<CryptoKey> {
  const cache = derived.get(base) ?? new Map<string, Promise<CryptoKey>>();
  derived.set(base, cache);
  const id = `${iterations}:${salt}`;
  let key = cache.get(id);
  if (!key) {
    key = crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    cache.set(id, key);
  }
  return key;
}

/** Everything outside the sealed data is bound to it, so it cannot be swapped or edited. */
const headerBytes = (f: Omit<SealedFile, 'data'>) => new TextEncoder().encode(JSON.stringify([f.app, f.sealed, f.savedAt, f.kdf.name, f.kdf.hash, f.kdf.iterations, f.kdf.salt, f.iv]));

export async function sealText(text: string, base: CryptoKey, savedAt: string): Promise<SealedFile> {
  let salt = ownSalt.get(base);
  if (!salt) {
    salt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
    ownSalt.set(base, salt);
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = { app: 'orbit' as const, sealed: 1 as const, savedAt, kdf: { name: 'PBKDF2' as const, hash: 'SHA-256' as const, iterations: KDF_ROUNDS, salt }, iv: toBase64(iv) };
  const key = await aesKey(base, salt, KDF_ROUNDS);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: headerBytes(header) }, key, new TextEncoder().encode(text));
  return { ...header, data: toBase64(new Uint8Array(sealed)) };
}

export async function openSealed(file: SealedFile, base: CryptoKey): Promise<string> {
  const { iterations, name, hash } = file.kdf;
  if (name !== 'PBKDF2' || hash !== 'SHA-256' || !Number.isInteger(iterations) || iterations < MIN_ROUNDS || iterations > MAX_ROUNDS) throw new Error('This file was encrypted in a way Sundial does not know.');
  let plain: ArrayBuffer;
  try {
    const key = await aesKey(base, file.kdf.salt, iterations);
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.iv), additionalData: headerBytes(file) }, key, fromBase64(file.data));
  } catch {
    throw new WrongPassphrase();
  }
  return new TextDecoder().decode(plain);
}
