#!/usr/bin/env node
/**
 * The encrypted vault and the password generator: node --test tests/vault.test.mjs
 *
 * Runs the real modules on an in-memory database: what is stored, what an attacker with a copy can
 * do with it, what a backup, a merge and Undo do to it, and how random the generator is.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? join(ROOT, 'src', specifier.slice(2)) : /^\.\.?\//.test(specifier) && context.parentURL?.endsWith('.ts') ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null;
    if (base) for (const file of [`${base}.ts`, join(base, 'index.ts')]) if (existsSync(file)) return { url: pathToFileURL(file).href, format: 'module-typescript', shortCircuit: true };
    return next(specifier, context);
  },
});
globalThis.__APP_VERSION__ = 'test';
globalThis.__STANDALONE__ = true;
const page = new EventTarget();
globalThis.window = Object.assign(page, { matchMedia: () => ({ matches: false, addEventListener() {} }), location: { hash: '' } });
window.top = window.self = window;
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', documentElement: { classList: { toggle() {} } } });
// Channels to other tabs stay open as long as the page does. Close them at the end, or Node never exits.
const channels = [];
globalThis.BroadcastChannel = class extends BroadcastChannel {
  constructor(name) {
    super(name);
    channels.push(this);
  }
};
test.after(() => channels.forEach((c) => c.close()));
// The same for the idle clock of a vault that a test leaves open.
const everyFew = globalThis.setInterval;
globalThis.setInterval = (...args) => everyFew(...args).unref();
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) };

const load = (path) => import(pathToFileURL(join(ROOT, 'src', `${path}.ts`)).href);
const box = await load('lib/vault/crypto');
const { createVault, WrongSecret, VaultClosed } = await load('lib/vault/index');
const L = await load('lib/vault/logins');
const G = await load('lib/vault/random');
const { WORDS, guessPower } = await load('lib/vault/strength');
const database = await load('db/database');
const backup = await load('db/backup');
const merge = await load('lib/merge');
const history = await load('store/history');
await database.initDatabase();
const db = () => database.db;

const MASTER = 'Maple-Drift7-Copper-Lantern-Oat';
const NEXT = 'Harbor-Violet-Quartz3-Tundra-Fig';
const NOW = '2026-12-29T10:00:00.000Z';
const SECRETS = ['hunter2-Tr0ub4dor', 'octocat@example.com', 'Github personal', 'recovery codes 1234', 'github.com'];
const DRAFT = { name: SECRETS[2], site: SECRETS[4], username: SECRETS[1], password: SECRETS[0], notes: SECRETS[3] };
const flip = (b64) => { const b = box.fromBase64(b64); b[b.length >> 1] ^= 1; return box.toBase64(b); };
const wipe = async () => { L.loginsVault.lock(); await backup.clearAllData(true); history.clearHistory(); };
let recovery;

test('keyring: the right password opens it, a wrong one or any changed byte does not', async () => {
  const { row, key, recoveryKey } = await box.createKeyring('t', MASTER, NOW);
  const place = box.placeOf(row.id, 'logins', 'a', 'head');
  const sealed = await box.sealJson(key, place, { x: 1 });
  assert.deepEqual(await box.openJson(await box.openKeyring(row, MASTER), place, sealed), { x: 1 });
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
  await assert.rejects(box.openKeyring(row, `${MASTER} `), WrongSecret);
  await assert.rejects(box.openKeyring({ ...row, password: { ...row.password, data: flip(row.password.data) } }, MASTER), WrongSecret);
  // Its header is bound in: another scope, or another id, does not open.
  await assert.rejects(box.openKeyring({ ...row, scope: 'finance' }, MASTER), WrongSecret);
  await assert.rejects(box.openKeyring({ ...row, id: 'other' }, MASTER), WrongSecret);
  // Weakened or absurd stretching is refused before any work is done.
  for (const kdf of [{ m: 8 }, { t: 1, m: 19456 }, { m: 4_000_000 }, { t: 1000 }, { name: 'none' }]) {
    const bad = { ...row, kdf: { ...row.kdf, ...kdf } };
    assert.equal(box.isKeyring(bad), false);
    await assert.rejects(box.openKeyring(bad, MASTER), /does not know/);
  }
  // The recovery key, typed the way people type.
  const typed = ` ${recoveryKey.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l')} `;
  const reset = await box.resetPassword(row, typed, NEXT, NOW);
  assert.deepEqual(await box.openJson(reset.key, place, sealed), { x: 1 });
  await assert.rejects(box.openKeyring(reset.row, MASTER), WrongSecret);
  await assert.rejects(box.resetPassword(row, box.newRecoveryKey(), NEXT, NOW), WrongSecret);
  await assert.rejects(box.resetPassword(row, 'too short', NEXT, NOW), WrongSecret);
  assert.ok(!JSON.stringify(row).includes(recoveryKey) && !JSON.stringify(row).includes(MASTER));
});

test('sealed text: unique, padded, and only good in its own place', async () => {
  const { row, key } = await box.createKeyring('t', MASTER, NOW);
  const at = (id, field = 'secret') => box.placeOf(row.id, 'logins', id, field);
  const [a, b] = await Promise.all([box.sealJson(key, at('a'), { password: 'x' }), box.sealJson(key, at('a'), { password: 'x' })]);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
  assert.equal(a.data.length, (await box.sealJson(key, at('a'), { password: 'x'.repeat(60) })).data.length, 'length says nothing about the password');
  await assert.rejects(box.openJson(key, at('b'), a));
  await assert.rejects(box.openJson(key, at('a', 'head'), a));
  await assert.rejects(box.openJson(key, at('a'), { ...a, data: flip(a.data) }));
});

test('sealing thousands of records takes one quick step each', async () => {
  const { row, key } = await box.createKeyring('t', MASTER, NOW);
  const start = performance.now();
  for (let i = 0; i < 40; i++) await Promise.all(Array.from({ length: 250 }, (_, j) => box.sealJson(key, box.placeOf(row.id, 'x', `${i}-${j}`, 'sealed'), { amount: j })));
  assert.ok(performance.now() - start < 15_000);
});

test('logins: nothing readable is stored, in the database, a backup, a snapshot or a sync file', async () => {
  recovery = await L.loginsVault.create(MASTER);
  const id = await L.saveLogin(null, DRAFT);
  const row = await db().logins.get(id);
  assert.deepEqual(Object.keys(row).sort(), ['head', 'id', 'secret', 'updatedAt', 'vault']);
  await backup.writeSnapshot(true);
  const everywhere = JSON.stringify(await backup.exportBackup()) + [...kept.values()].join('');
  assert.ok(everywhere.includes(row.secret.data), 'the backup carries the sealed login');
  for (const s of [...SECRETS, MASTER, recovery]) assert.ok(!everywhere.includes(s) && !everywhere.includes(btoa(s)), s);
  assert.equal((await L.readSecret(id)).password, DRAFT.password);
  assert.equal((await L.readHead(row)).name, DRAFT.name);
});

test('locked: no login can be read or written, and only the master password opens it', async () => {
  const [row] = await db().logins.toArray();
  L.loginsVault.lock();
  await assert.rejects(L.readHead(row), VaultClosed);
  await assert.rejects(L.readSecret(row.id), VaultClosed);
  await assert.rejects(L.saveLogin(null, DRAFT), VaultClosed);
  await assert.rejects(L.loginsVault.unlock('Password123!'), WrongSecret);
  assert.equal(L.loginsVault.isOpen(), false);
  // Locking while the slow part runs wins.
  const late = L.loginsVault.unlock(MASTER);
  L.loginsVault.lock();
  await assert.rejects(late, VaultClosed);
  assert.equal(L.loginsVault.isOpen(), false);
  await L.loginsVault.unlock(MASTER);
  assert.equal((await L.readSecret(row.id)).password, DRAFT.password);
});

test('locks itself after the idle time, and a first key after a long pause does not count as use', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  // In small steps, as time passes: the vault takes one big jump for the computer having slept.
  const wait = (seconds) => { for (let i = 0; i < seconds; i += 5) t.mock.timers.tick(5000); };
  await L.loginsVault.unlock(MASTER);
  wait(240);
  page.dispatchEvent(new Event('keydown'));
  wait(240);
  assert.equal(L.loginsVault.isOpen(), true, 'still in use');
  wait(70);
  assert.equal(L.loginsVault.isOpen(), false, 'idle for five minutes');
  await L.loginsVault.unlock(MASTER);
  // The computer slept: no ticks ran, then a key is pressed.
  t.mock.timers.setTime(Date.now() + 60 * 60_000);
  page.dispatchEvent(new Event('keydown'));
  assert.equal(L.loginsVault.isOpen(), false, 'slept');
  t.mock.timers.reset();
  await L.loginsVault.unlock(MASTER);
});

test('editing keeps the old password, and Undo and Redo work on sealed rows', async () => {
  const [{ id }] = await db().logins.toArray();
  await L.saveLogin(id, { ...DRAFT, password: 'new one' });
  const s = await L.readSecret(id);
  assert.equal(s.password, 'new one');
  assert.equal(s.history[0].password, DRAFT.password);
  await history.undoLast();
  assert.equal((await L.readSecret(id)).password, DRAFT.password);
  await history.redoLast();
  assert.equal((await L.readSecret(id)).password, 'new one');
  await L.deleteLogin(id);
  assert.equal(await db().logins.count(), 0);
  await history.undoLast();
  assert.equal((await L.readSecret(id)).password, 'new one');
});

test('a new master password: the old one stops working, every login still opens', async () => {
  const [{ id }] = await db().logins.toArray();
  await assert.rejects(L.loginsVault.changePassword('wrong', NEXT), WrongSecret);
  await L.loginsVault.changePassword(MASTER, NEXT);
  L.loginsVault.lock();
  await assert.rejects(L.loginsVault.unlock(MASTER), WrongSecret);
  await L.loginsVault.recover(recovery, MASTER);
  assert.equal((await L.readSecret(id)).password, 'new one');
  const fresh = await L.loginsVault.changeRecoveryKey(MASTER);
  await assert.rejects(L.loginsVault.recover(recovery, NEXT), WrongSecret);
  recovery = fresh;
});

test('the recovery key can be shown again until it is saved, and only by the open vault', async () => {
  const { vault, code } = await L.loginsVault.keyToSave();
  assert.equal(code, recovery);
  assert.ok(!JSON.stringify(await db().keyring.toArray()).includes(recovery));
  L.loginsVault.lock();
  assert.equal(await L.loginsVault.keyToSave(), null);
  await assert.rejects(L.loginsVault.keySaved(), VaultClosed);
  await L.loginsVault.unlock(MASTER);
  assert.equal((await L.loginsVault.keyToSave()).code, recovery, 'after a lock');
  await L.loginsVault.changePassword(MASTER, NEXT);
  await L.loginsVault.changePassword(NEXT, MASTER);
  assert.equal((await L.loginsVault.keyToSave()).code, recovery, 'after a new master password');
  await L.loginsVault.keySaved();
  assert.deepEqual(await L.loginsVault.keyToSave(), { vault, code: null });
  assert.ok(!(await db().keyring.toArray()).some((r) => 'unsaved' in r), 'no copy is left');
  // It still opens the vault.
  await L.loginsVault.recover(recovery, MASTER);
});

test('a restore never loses a login: missing ones come back, newer ones stay, old backups change nothing', async () => {
  const [{ id }] = await db().logins.toArray();
  const before = await backup.exportBackup();
  await L.saveLogin(id, { ...DRAFT, password: 'newest' });
  const second = await L.saveLogin(null, { ...DRAFT, name: 'Second' });
  await backup.importBackup(before, 'replace');
  assert.equal((await L.readSecret(id)).password, 'newest');
  assert.ok(await db().logins.get(second));
  const old = { ...before, schemaVersion: 5 };
  delete old.keyring;
  delete old.logins;
  await backup.importBackup(old, 'replace');
  assert.equal(await db().logins.count(), 2);
  await backup.startFresh();
  assert.equal(await db().logins.count(), 2, 'Start fresh keeps logins');
  const full = await backup.exportBackup();
  await backup.startFresh(true);
  assert.equal((await db().logins.count()) + (await db().keyring.count()), 0, 'Delete all data takes them');
  L.loginsVault.lock();
  await backup.importBackup(full, 'merge');
  await L.loginsVault.unlock(MASTER);
  assert.equal((await L.readSecret(id)).password, 'newest');
  // Rubbish in a file someone edited is left out.
  await backup.importBackup({ ...before, logins: [null, 5, {}, { id: 'x' }], keyring: [{ id: 'k', scope: 'logins', updatedAt: 'z' }] }, 'merge');
  assert.equal((await L.loginsVault.keyrings()).length, 1);
  assert.equal(await db().logins.count(), 2);
});

test('two devices that each made a vault: a merge keeps both, and joining opens both with one password', async () => {
  await wipe();
  await L.loginsVault.create(NEXT);
  const there = await L.saveLogin(null, { ...DRAFT, name: 'From the other device' });
  const other = await backup.exportBackup();
  await wipe();
  await L.loginsVault.create(MASTER);
  const here = await L.saveLogin(null, DRAFT);
  const mine = await backup.exportBackup();

  const file = { app: 'orbit', kind: 'sync', format: 1, deviceId: 'b', deviceName: 'B', savedAt: NOW, sampleData: false, stamps: {}, tombstones: {}, backup: other };
  const plan = merge.planMerge(mine, merge.trackChanges(merge.emptySyncState(), mine, NOW), file);
  assert.deepEqual(plan.added.map((x) => x.collection).sort(), ['keyring', 'logins']);
  assert.equal(plan.updated.length + plan.deleted.length, 0);
  assert.equal(merge.rowTitle('logins', plan.added[0].row), 'Saved login');
  for (const x of plan.added) await db().table(x.collection).put(x.row);

  const foreign = await db().logins.get(there);
  assert.equal(L.loginsVault.canOpen(foreign), false);
  await assert.rejects(L.loginsVault.join('nope'), WrongSecret);
  await L.loginsVault.join(NEXT);
  assert.equal((await L.readHead(foreign)).name, 'From the other device');
  L.loginsVault.lock();
  await L.loginsVault.unlock(MASTER);
  assert.equal((await L.readSecret(there)).password, DRAFT.password);
  assert.equal((await L.readSecret(here)).password, DRAFT.password);
});

test('vaults of different sections are separate', async () => {
  const other = createVault({ scope: 'other', name: 'Other', tables: { logins: ['head'] } });
  await other.create(MASTER);
  const [row] = await db().logins.toArray();
  await assert.rejects(other.open('logins', row, 'head'), VaultClosed);
  await assert.rejects(other.seal('logins', 'a', 'secret', 1), /not a sealed field/);
  L.loginsVault.lock();
  assert.equal(other.isOpen(), true);
  other.lock();
  await L.loginsVault.unlock(MASTER);
});

test('import: exports of common password managers, character for character', async () => {
  const chrome = 'name,url,username,password,note\ngithub.com,https://github.com/login,me," a""b,c\'=\n x ",hi\nEmpty,https://x.com,me,,\n';
  const { logins, skipped } = L.readLoginCSV(chrome);
  assert.equal(skipped, 1);
  assert.deepEqual(logins, [{ name: 'github.com', site: 'https://github.com/login', username: 'me', password: ' a"b,c\'=\n x ', notes: 'hi' }]);
  assert.equal(L.readLoginCSV("Title,URL,Username,Password,Notes,OTPAuth\nBank,https://bank.com,me,'=1+1,,").logins[0].password, "'=1+1");
  assert.equal(L.readLoginCSV('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Bit,,,0,"https://a.com,https://b.com",me,pw,').logins[0].site, 'https://a.com');
  assert.equal(L.readLoginCSV('"url","username","password","httpRealm"\n"https://www.bbc.co.uk","me","pw",""').logins[0].name, 'Bbc');
  assert.throws(() => L.readLoginCSV('title,status\na,todo'), /no password column/);
  const count = await db().logins.count();
  assert.deepEqual([(await L.importLogins([...logins, ...logins])).added, (await L.importLogins(logins)).known], [1, 1]);
  await history.undoLast();
  assert.equal(await db().logins.count(), count);
  // The same file dropped on Settings must not become projects, in the clear.
  const projects = await db().projects.count();
  await assert.rejects(backup.importCSV(chrome), /Passwords page/);
  assert.equal(await db().projects.count(), projects);
});

test('reused and weak passwords are found', async () => {
  await wipe();
  await L.loginsVault.create(MASTER);
  const a = await L.saveLogin(null, { ...DRAFT, password: 'Password123!' });
  const b = await L.saveLogin(null, { ...DRAFT, password: 'Password123!' });
  const c = await L.saveLogin(null, { ...DRAFT, password: 'vK7#mQ2x!Rt9pLw4' });
  const found = await L.checkLogins(await db().logins.toArray());
  assert.equal(found.get(a).shared, 1);
  assert.equal(found.get(b).shared, 1);
  assert.equal(found.get(c).shared, 0);
  assert.ok(found.get(a).power < 8 && found.get(c).power > 13);
  assert.ok(guessPower('octocat2026', ['octocat@example.com']) < 8, 'words from the login itself count as known');
});

test('sites: only real web addresses open', () => {
  assert.equal(L.siteUrl('github.com'), 'https://github.com/');
  assert.equal(L.siteUrl('http://a.com/x'), 'http://a.com/x');
  for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'https://bank.com@evil.site', 'my bank', '', 'data:text/html,x', 'ssh://a.com']) assert.equal(L.siteUrl(bad), null, bad);
});

test('generator: every result has the promised form, and stays within a site limit', () => {
  assert.equal(new Set(WORDS).size, 7773);
  assert.ok(!WORDS.includes('password'), 'sites refuse it');
  for (let i = 0; i < 3000; i++) {
    const m = G.memorable(WORDS, { words: 4, separator: '-', maxLength: null });
    assert.match(m.text, /^(?=[^0-9]*[0-9][^0-9]*$)[A-Z][a-z]+\d?(-[A-Z][a-z]+\d?){3}$/);
    const r = G.randomPassword(8, true).text;
    assert.ok(r.length === 8 && /[A-Z]/.test(r) && /[a-z]/.test(r) && /\d/.test(r) && /[^A-Za-z0-9]/.test(r) && !/[Il1O0]/.test(r), r);
    assert.match(G.randomPin(6).text, /^\d{6}$/);
  }
  for (const maxLength of [16, 20, 24, 32]) for (let i = 0; i < 300; i++) assert.ok(G.memorable(WORDS, { words: 5, separator: '-', maxLength }).text.length <= maxLength);
  assert.throws(() => G.memorable(WORDS, { words: 3, separator: '-', maxLength: 8 }), RangeError);
  assert.ok(Math.abs(G.memorable(WORDS, { words: 4, separator: '-', maxLength: null }).bits - (4 * Math.log2(7773) + Math.log2(40))) < 1e-9);
});

test('generator: numbers are evenly spread', () => {
  for (const n of [10, 25, 7776]) {
    const draws = Math.max(60_000, n * 30);
    const seen = new Uint32Array(n);
    for (let i = 0; i < draws; i++) seen[G.randomInt(n)]++;
    const want = draws / n;
    const chi = seen.reduce((sum, x) => sum + (x - want) ** 2 / want, 0);
    // Six standard deviations: a fair generator fails this about once in a billion runs.
    assert.ok(Math.abs(chi - (n - 1)) < 6 * Math.sqrt(2 * (n - 1)) + 10, `n=${n} chi=${chi}`);
  }
  for (const bad of [0, -1, 1.5, 2 ** 33]) assert.throws(() => G.randomInt(bad), RangeError);
});

test('no Math.random, storage or network anywhere near a secret', () => {
  for (const f of ['crypto', 'random', 'index', 'logins', 'strength', 'clipboard']) {
    const src = readFileSync(join(ROOT, 'src/lib/vault', `${f}.ts`), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    assert.doesNotMatch(src, /Math\.random|localStorage|sessionStorage|fetch\(|XMLHttpRequest|console\./, f);
  }
});
