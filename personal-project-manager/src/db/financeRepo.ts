/**
 * Finances in memory and on disk. On disk there are only sealed rows; the readable copy lives only
 * here, while Finances is open on screen, and is dropped when it locks or is left. Every change goes through
 * `saveFinance`, which seals first and then writes everything in one transaction with one Undo step.
 * Undo works on sealed rows, so the history never holds a readable amount either.
 */
import { liveQuery } from 'dexie';
import { db } from './database';
import { createStore, useStore } from '@/store/createStore';
import { recordHistory, type HistoryEntry } from '@/store/history';
import { financeVault } from '@/lib/finance/vault';
import { packSheet, sheetKey, unpackSheet } from '@/lib/finance/sheets';
import { DEFAULT_PREFS, standing } from '@/lib/finance/sums';
import { guessCurrency } from '@/lib/finance/money';
import { nowISO, todayISO, uid } from '@/lib/utils';
import type { CustomTag, FinancePrefs, FinanceRecord, FinanceRow, ImportNote, OweItem, OwnItem, Pot, Snapshot, StoredSheet, TagRule, Txn } from '@/types/finance';

export interface FinanceData {
  /** False until the first read after unlocking. */
  loaded: boolean;
  own: OwnItem[];
  owe: OweItem[];
  txns: Txn[];
  rules: TagRule[];
  tags: CustomTag[];
  pots: Pot[];
  snaps: Snapshot[];
  /** Statements brought in, oldest first. */
  imports: ImportNote[];
  prefs: FinancePrefs;
  /** Rows sealed with another lock, or damaged: kept as they are, never shown. */
  unreadable: number;
}

const freshPrefs = (): FinancePrefs => ({ id: '', createdAt: '', currency: guessCurrency(), ...DEFAULT_PREFS });
const empty = (): FinanceData => ({ loaded: false, own: [], owe: [], txns: [], rules: [], tags: [], pots: [], snaps: [], imports: [], prefs: freshPrefs(), unreadable: 0 });
const store = createStore<FinanceData>(empty());
export const useFinance = <S,>(select: (d: FinanceData) => S): S => useStore(store, select);
export const getFinance = (): FinanceData => store.get();

/** What has been opened, by row, so a change only opens the rows it touched. */
interface Opened {
  row: FinanceRow;
  record: Exclude<FinanceRecord, Txn> | null;
  /** For a month of payments. */
  sheet: { key: string; txns: Txn[] } | null;
}
type AllOpened = Map<string, Opened>;
let opened: AllOpened = new Map();
/** Finances is on screen: what is read may be kept in memory. */
let live = false;
let turn = 0;
let shown = 0;

function arrange(all: AllOpened): FinanceData {
  const d = empty();
  d.loaded = true;
  const keys = new Set<string>();
  const snaps = new Map<string, Snapshot>();
  // Oldest change first, so when two devices each made the same month or choices, the newer one counts.
  const list = [...all.values()].sort((a, b) => a.row.updatedAt.localeCompare(b.row.updatedAt));
  for (const { record: r } of list) {
    if (!r) continue;
    if (r.kind === 'own') d.own.push(r);
    else if (r.kind === 'owe') d.owe.push(r);
    else if (r.kind === 'rule') d.rules.push(r);
    else if (r.kind === 'tag') d.tags.push(r);
    else if (r.kind === 'pot') d.pots.push(r);
    else if (r.kind === 'snap') snaps.set(r.month, r);
    else if (r.kind === 'import') d.imports.push(r);
    else if (r.kind === 'prefs') d.prefs = { ...freshPrefs(), ...r };
  }
  for (let i = list.length - 1; i >= 0; i--) {
    const { sheet, record } = list[i];
    if (!sheet && !record) d.unreadable++;
    for (const t of sheet?.txns ?? []) {
      // The same statement imported on two devices: each line once, the newer copy.
      const key = lineKey(t);
      if (keys.has(key)) continue;
      keys.add(key);
      d.txns.push(t);
    }
  }
  d.snaps = [...snaps.values()];
  const made = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  for (const l of [d.own, d.owe, d.tags, d.pots, d.imports]) l.sort(made);
  // Newest first; lines of one day keep the order of the statement, newest at the top.
  d.txns.sort((a, b) => b.date.localeCompare(a.date) || made(b, a));
  return d;
}
const lineKey = (t: Txn) => `${t.account}|${t.key}`;

async function openRow(row: FinanceRow): Promise<Opened> {
  try {
    const value = await financeVault.open<Exclude<FinanceRecord, Txn> | StoredSheet>('finance', row, 'sealed');
    if (value.kind !== 'sheet') return { row, record: value, sheet: null };
    return { row, record: null, sheet: { key: `${value.account}|${value.month}`, txns: await unpackSheet(value) } };
  } catch {
    // Another device's vault that was not joined yet, or a damaged row: kept, never shown.
    return { row, record: null, sheet: null };
  }
}

/** Open what is on disk now; a row that did not change is not opened again. Shown only if nothing newer was. */
async function load(): Promise<AllOpened> {
  const mine = ++turn;
  const rows = await db.finance.toArray();
  const list = await Promise.all(
    rows.map((row) => {
      const had = opened.get(row.id);
      return had && (had.record || had.sheet) && same(had.row, row) ? { ...had, row } : openRow(row);
    }),
  );
  const next: AllOpened = new Map(list.map((o) => [o.row.id, o]));
  if (live && mine > shown) {
    shown = mine;
    opened = next;
    store.set(arrange(next));
  }
  return next;
}
const same = (a: FinanceRow, b: FinanceRow) => JSON.stringify(a.sealed) === JSON.stringify(b.sealed);

/** Read and follow the records while Finances is on screen. Leaving or locking forgets them. */
export function openFinance(): () => void {
  live = true;
  const reading = liveQuery(() => db.finance.toArray()).subscribe({ next: () => void load() });
  return () => {
    reading.unsubscribe();
    live = false;
    opened = new Map();
    store.set(empty());
  };
}

type Draft<T> = T extends FinanceRecord ? Omit<T, 'id' | 'createdAt'> & { id?: string; createdAt?: string } : never;
export type FinanceDraft = Draft<FinanceRecord>;

/** Give a new record its id and time. */
export const financeRecord = <T extends FinanceDraft>(r: T): T & { id: string; createdAt: string } => ({ ...r, id: r.id || uid(), createdAt: r.createdAt || nowISO() });

const monthNow = () => todayISO().slice(0, 7);

/** This month's picture of what is owned and owed, after a change. */
function snapshotAfter(d: FinanceData, put: FinanceRecord[], drop: Set<string>): Snapshot | null {
  const touched = put.some((r) => r.kind === 'own' || r.kind === 'owe') || [...drop].some((id) => d.own.some((i) => i.id === id) || d.owe.some((i) => i.id === id));
  if (!touched) return null;
  const after = <T extends OwnItem | OweItem>(list: T[], kind: T['kind']): T[] => {
    const m = new Map(list.filter((i) => !drop.has(i.id)).map((i) => [i.id, i]));
    for (const r of put) if (r.kind === kind) m.set(r.id, r as T);
    return [...m.values()];
  };
  const s = standing(after(d.own, 'own'), after(d.owe, 'owe'));
  // Everything was cleared: no line of zeros to start the next one with.
  if (!s.types.length && !s.owe && d.snaps.every((x) => drop.has(x.id))) return null;
  const month = monthNow();
  const had = d.snaps.find((x) => x.month === month);
  return { ...(had ?? financeRecord({ kind: 'snap' as const, month, own: {}, owe: 0 })), own: Object.fromEntries(s.types.map((t) => [t.type, t.total])), owe: s.owe };
}

/** The months of payments a change touches, rewritten. Copies of a changed line in other months' rows go too. */
function sheetsAfter(all: AllOpened, now: Txn[], put: Txn[], drop: Set<string>): { rows: { id: string; createdAt: string; key: string; txns: Txn[] }[]; gone: string[] } {
  const changed = new Set(put.map((t) => t.id));
  const away = new Set([...now.filter((t) => drop.has(t.id) || changed.has(t.id)).map(lineKey), ...put.map(lineKey)]);
  const months = new Map<string, { id: string; createdAt: string; key: string; txns: Txn[]; touched: boolean }>();
  const extra: string[] = [];
  for (const [id, o] of all) {
    if (!o.sheet) continue;
    const kept = o.sheet.txns.filter((t) => !away.has(lineKey(t)));
    const touched = kept.length !== o.sheet.txns.length;
    if (touched && !kept.length) extra.push(id);
    const had = months.get(o.sheet.key);
    // Two rows for one month (from two devices) stay two; new lines go into the first.
    if (!had) months.set(o.sheet.key, { id, createdAt: nowISO(), key: o.sheet.key, txns: kept, touched });
    else if (touched) months.set(`${o.sheet.key}#${id}`, { id, createdAt: nowISO(), key: o.sheet.key, txns: kept, touched });
  }
  for (const t of put) {
    const key = sheetKey(t);
    let m = months.get(key);
    if (!m) months.set(key, (m = { id: uid(), createdAt: nowISO(), key, txns: [], touched: true }));
    m.txns.push(t);
    m.touched = true;
  }
  const rows = [...months.values()].filter((m) => m.touched && m.txns.length);
  const written = new Set(rows.map((r) => r.id));
  return { rows, gone: extra.filter((id) => !written.has(id)) };
}

const seal = async (id: string, value: unknown): Promise<FinanceRow> => ({ id, vault: financeVault.id(), updatedAt: nowISO(), sealed: await financeVault.seal('finance', id, 'sealed', value) });

let queue: Promise<unknown> = Promise.resolve();
/** Save and delete records as one step that Ctrl+Z takes back. Saves run one after another, each on what the last one left. */
export function saveFinance(label: string, put: FinanceRecord[], dropIds: string[] = []): Promise<HistoryEntry | null> {
  const run = queue.then(() => write(label, put, dropIds));
  queue = run.catch(() => {});
  return run;
}

async function write(label: string, put: FinanceRecord[], dropIds: string[]): Promise<HistoryEntry | null> {
  const drop = new Set(dropIds);
  if (!put.length && !drop.size) return null;
  // From disk, not from the screen: Undo or another window may have changed something a moment ago.
  const all = await load();
  const d = arrange(all);
  const snap = snapshotAfter(d, put, drop);
  const plain = put.filter((r): r is Exclude<FinanceRecord, Txn> => r.kind !== 'txn');
  if (snap) plain.push(snap);
  const lines = put.filter((r): r is Txn => r.kind === 'txn');
  const hasLines = lines.length > 0 || d.txns.some((t) => drop.has(t.id));
  const sheets = hasLines ? sheetsAfter(all, d.txns, lines, drop) : { rows: [], gone: [] };
  const rows = await Promise.all([
    ...plain.map((r) => seal(r.id, r)),
    ...sheets.rows.map(async (s) => {
      const [account, month] = s.key.split('|');
      const sheet: StoredSheet = { kind: 'sheet', id: s.id, createdAt: s.createdAt, account, month, ...(await packSheet(s.txns)) };
      return seal(s.id, sheet);
    }),
  ]);
  const gone = [...[...drop].filter((id) => all.has(id)), ...sheets.gone];
  const ids = [...rows.map((r) => r.id), ...gone];
  const table = db.finance;
  const apply = (add: FinanceRow[], remove: string[]) =>
    db.transaction('rw', table, async () => {
      if (remove.length) await table.bulkDelete(remove);
      if (add.length) await table.bulkPut(add);
    });
  const before = await table.bulkGet(ids);
  await apply(rows, gone);
  // On screen at once, and the next save builds on it.
  await load();
  // A row put back counts as changed now, so a synced device takes it over what it had.
  const now = (list: FinanceRow[]) => list.map((r) => ({ ...r, updatedAt: nowISO() }));
  return recordHistory({
    label,
    undo: () => apply(now(before.filter((r): r is FinanceRow => !!r)), ids.filter((_, i) => !before[i])),
    redo: () => apply(now(rows), gone),
  });
}

export const saveOne = (label: string, r: FinanceDraft): Promise<HistoryEntry | null> => saveFinance(label, [financeRecord(r) as FinanceRecord]);
export const savePrefs = (patch: Partial<FinancePrefs>): Promise<HistoryEntry | null> => saveOne('change finance choices', { ...store.get().prefs, ...patch });

/** Clear every record that can be read, as one step. The lock itself stays. */
export const clearFinance = (label: string): Promise<HistoryEntry | null> => saveFinance(label, [], [...opened].filter(([, o]) => o.record).map(([id]) => id).concat(store.get().txns.map((t) => t.id)));
