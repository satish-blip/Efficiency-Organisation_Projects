/** Saved logins: the vault they live in, and every read and write of them. */
import { db } from '@/db/database';
import { deleteRow } from '@/db/removal';
import { parseCSVRows } from '@/lib/csv';
import { nowISO, pluralize, uid } from '@/lib/utils';
import { recordHistory, type HistoryEntry } from '@/store/history';
import type { LoginRow } from '@/types/vault';
import { createVault } from './index';

export const loginsVault = createVault({ scope: 'logins', name: 'Passwords', tables: { logins: ['head', 'secret'] } });

/** What the list needs. Opened for every login while the page is open. */
export interface LoginHead {
  name: string;
  site: string;
  username: string;
  createdAt: string;
  /** When the password last changed. */
  passwordAt: string;
}
/** Opened when it is shown, copied or edited, and to compare passwords. */
export interface LoginSecret {
  password: string;
  notes: string;
  /** Earlier passwords, newest first. */
  history: { password: string; until: string }[];
}
export interface Login extends LoginHead {
  id: string;
  updatedAt: string;
}
export type LoginDraft = Pick<LoginHead, 'name' | 'site' | 'username'> & Pick<LoginSecret, 'password' | 'notes'>;

const KEEP_OLD = 10;

const text = (x: unknown): string => (typeof x === 'string' ? x : '');

export async function readHead(row: LoginRow): Promise<Login> {
  const h = await loginsVault.open<LoginHead>('logins', row, 'head');
  return { id: row.id, updatedAt: row.updatedAt, name: text(h.name), site: text(h.site), username: text(h.username), createdAt: text(h.createdAt), passwordAt: text(h.passwordAt) };
}
export async function readSecret(id: string): Promise<LoginSecret> {
  const row = await db.logins.get(id);
  if (!row) throw new Error('This login was deleted.');
  return secretOf(row);
}
export async function secretOf(row: LoginRow): Promise<LoginSecret> {
  const s = await loginsVault.open<LoginSecret>('logins', row, 'secret');
  return { password: text(s.password), notes: text(s.notes), history: Array.isArray(s.history) ? s.history : [] };
}

async function sealLogin(id: string, head: LoginHead, secret: LoginSecret): Promise<LoginRow> {
  const vault = loginsVault.id();
  const [h, s] = await Promise.all([loginsVault.seal('logins', id, 'head', head), loginsVault.seal('logins', id, 'secret', secret)]);
  return { id, vault, updatedAt: nowISO(), head: h, secret: s };
}

/** Put rows in, and let Ctrl+Z take them out again or bring back what they replaced. Undo holds only sealed rows. */
async function store(rows: LoginRow[], label: string): Promise<HistoryEntry> {
  const ids = rows.map((r) => r.id);
  const before = (await db.logins.bulkGet(ids)).filter((r): r is LoginRow => !!r);
  const now = (list: LoginRow[]) => list.map((r) => ({ ...r, updatedAt: nowISO() }));
  await db.logins.bulkPut(rows);
  return recordHistory({
    label,
    undo: () =>
      db.transaction('rw', db.logins, async () => {
        await db.logins.bulkDelete(ids);
        await db.logins.bulkPut(now(before));
      }),
    redo: async () => {
      await db.logins.bulkPut(now(rows));
    },
  });
}

/** Save a new login (`id` null) or changes to one. A replaced password is kept in its history. */
export async function saveLogin(id: string | null, draft: LoginDraft): Promise<string> {
  const now = nowISO();
  const row = id ? await db.logins.get(id) : undefined;
  if (id && !row) throw new Error('This login was deleted.');
  const old = row ? { head: await readHead(row), secret: await secretOf(row) } : null;
  const changed = old?.secret.password !== draft.password;
  const history = old?.secret.password && changed ? [{ password: old.secret.password, until: now }, ...old.secret.history].slice(0, KEEP_OLD) : old?.secret.history ?? [];
  const to = id ?? uid();
  const head: LoginHead = {
    name: draft.name.trim() || siteName(draft.site) || draft.username.trim() || 'Untitled',
    site: draft.site.trim(),
    username: draft.username.trim(),
    createdAt: old?.head.createdAt || now,
    passwordAt: changed ? now : old?.head.passwordAt || now,
  };
  await store([await sealLogin(to, head, { password: draft.password, notes: draft.notes, history })], old ? 'edit login' : 'add login');
  return to;
}

/** For askDelete. The label stays general: it can show after the vault is locked. */
export const deleteLogin = (id: string): Promise<HistoryEntry | null> => deleteRow(db.logins, id, 'delete login');

/* --------------------------------------------------------------------------------- Sites */

/** The address to open, only when it is a web address. A bare "bank.com" gets https. */
export function siteUrl(site: string): string | null {
  const s = site.trim();
  if (!s || /\s/.test(s)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    // An address with a name in front ("https://bank.com@evil.site") only serves to mislead.
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}
export function siteHost(site: string): string {
  const url = siteUrl(site);
  return url ? new URL(url).hostname.replace(/^www\./, '') : site.trim();
}
/** "Github" from github.com: a name to start with. */
export function siteName(site: string): string {
  const url = siteUrl(site);
  if (!url) return '';
  const parts = siteHost(site).split('.');
  const second = parts.length > 2 && /^(co|com|org|net|gov|ac|edu)$/.test(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2];
  return second ? second[0].toUpperCase() + second.slice(1) : '';
}

/* -------------------------------------------------------------------------------- Import */

/** Column names used by Chrome, Edge, Safari, Firefox, 1Password, Bitwarden and LastPass. */
const COLUMNS: Record<keyof LoginDraft, string[]> = {
  name: ['name', 'title'],
  site: ['url', 'login_uri', 'website', 'web site'],
  username: ['username', 'login_username', 'login name', 'user name'],
  password: ['password', 'login_password'],
  notes: ['notes', 'note', 'extra'],
};

/** Read another password manager's CSV export. Passwords come through character for character. */
export function readLoginCSV(csv: string): { logins: LoginDraft[]; skipped: number } {
  const [header, ...rows] = parseCSVRows(csv);
  const names = (header ?? []).map((h) => h.trim().toLowerCase());
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, options]) => [k, options.map((o) => names.indexOf(o)).find((i) => i >= 0) ?? -1])) as Record<keyof LoginDraft, number>;
  if (at.password < 0) throw new Error('This file has no password column. Export your passwords as CSV from your browser or password manager.');
  const logins: LoginDraft[] = [];
  let skipped = 0;
  for (const row of rows) {
    const get = (k: keyof LoginDraft) => (at[k] < 0 ? '' : row[at[k]] ?? '');
    const password = get('password');
    if (!password) {
      if (row.some((x) => x.trim())) skipped++;
      continue;
    }
    // Bitwarden puts several addresses in one cell.
    const site = get('site').split(',')[0].trim();
    logins.push({ name: get('name').trim() || siteName(site) || site, site, username: get('username').trim(), password, notes: get('notes') });
  }
  return { logins, skipped };
}

/** Add imported logins, leaving out ones that are here already (same site, user name and password). */
export async function importLogins(list: LoginDraft[]): Promise<{ added: number; known: number; entry: HistoryEntry | null }> {
  const same = (x: Pick<LoginDraft, 'site' | 'username' | 'password'>) => JSON.stringify([siteHost(x.site).toLowerCase(), x.username.trim().toLowerCase(), x.password]);
  const have = new Set<string>();
  for (const row of await db.logins.toArray()) {
    if (!loginsVault.canOpen(row)) continue;
    const [head, secret] = await Promise.all([readHead(row), secretOf(row)]);
    have.add(same({ ...head, password: secret.password }));
  }
  const now = nowISO();
  const rows: LoginRow[] = [];
  for (const { password, notes, ...x } of list) {
    const mark = same({ ...x, password });
    if (have.has(mark)) continue;
    have.add(mark);
    rows.push(await sealLogin(uid(), { ...x, name: x.name || 'Untitled', createdAt: now, passwordAt: now }, { password, notes, history: [] }));
  }
  const entry = rows.length ? await store(rows, `import ${pluralize(rows.length, 'login')}`) : null;
  return { added: rows.length, known: list.length - rows.length, entry };
}

/* -------------------------------------------------------------------------------- Checks */

export interface Check {
  /** Powers of ten: guesses the password would take. */
  power: number;
  /** How many other logins use the same password. */
  shared: number;
}

/** Look for weak and reused passwords. The passwords are compared in memory and not kept. */
export async function checkLogins(rows: LoginRow[]): Promise<Map<string, Check>> {
  const { guessPower } = await import('./strength');
  const uses = new Map<string, string[]>();
  const power = new Map<string, number>();
  for (const row of rows) {
    if (!loginsVault.canOpen(row)) continue;
    const [head, { password }] = await Promise.all([readHead(row), secretOf(row)]);
    if (!password) continue;
    uses.set(password, [...(uses.get(password) ?? []), row.id]);
    power.set(row.id, guessPower(password, [head.name, siteHost(head.site), head.username]));
  }
  const out = new Map<string, Check>();
  for (const ids of uses.values()) for (const id of ids) out.set(id, { power: power.get(id)!, shared: ids.length - 1 });
  return out;
}
