/** Encrypted records: what a vault stores. Everything readable in them is listed here; the rest is ciphertext. */

/** AES-256-GCM output, both parts base64. */
export interface Sealed {
  iv: string;
  data: string;
}

/** How a master password was turned into a key. Stored, so it can be made stronger later. */
export interface VaultKdf {
  name: 'argon2id';
  /** Memory in KiB, passes, lanes. */
  m: number;
  t: number;
  p: number;
  salt: string;
}

/**
 * One vault: its random data key, locked up once per way of opening it. The data key itself and the
 * master password are never stored, and the recovery key only until it is saved (see `unsaved`).
 */
export interface KeyringRow {
  id: string;
  /** What the vault holds, e.g. 'logins'. Every feature has a vault, and a master password, of its own. */
  scope: string;
  v: 1;
  createdAt: string;
  updatedAt: string;
  kdf: VaultKdf;
  /** The data key under the master password. */
  password: Sealed;
  /** The data key under the recovery key. */
  recovery: Sealed;
  /** The recovery key under the data key, only until the person says it is saved: then it can be shown again. */
  unsaved?: Sealed;
  /** The data key under another vault's data key (by vault id), so opening that one opens this one too. */
  linked?: Record<string, Sealed>;
}

/** A record of a vault with one encrypted part. Features may use other field names (see VaultTable). */
export interface SealedRow {
  id: string;
  /** The vault (keyring id) it was sealed with. */
  vault: string;
  updatedAt: string;
  sealed: Sealed;
}

/** A saved login. The page's list needs only `head`; `secret` is opened when a password is shown or copied. */
export interface LoginRow {
  id: string;
  vault: string;
  updatedAt: string;
  head: Sealed;
  secret: Sealed;
}
