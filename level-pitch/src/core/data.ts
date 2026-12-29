/** Decodes the packed scorecards into typed columns. No rows are dropped or altered here. */
export type Fmt = 0 | 1 | 2;
export const FMT_NAMES = ['Test', 'ODI', 'T20I'] as const;
export const FMT_KEYS = ['test', 'odi', 't20i'] as const;

export interface Player { id: number; name: string; team: number; born: number; type: 0 | 1 | 2 }

export interface Data {
  teams: string[]; countries: string[]; players: Player[];
  nM: number; mFmt: Uint8Array; mDay: Uint16Array; mYear: Uint16Array; mT1: Uint8Array; mT2: Uint8Array; mWin: Uint8Array; mHost: Uint8Array;
  nB: number; bM: Uint16Array; bPid: Uint16Array; bPos: Uint8Array; bRuns: Uint16Array; bBalls: Int16Array; b4: Uint8Array; b6: Uint8Array; bInn: Uint8Array; bOut: Uint8Array; bTeam: Uint8Array; bOpp: Uint8Array;
  nW: number; wM: Uint16Array; wPid: Uint16Array; wBalls: Uint16Array; wMdn: Uint8Array; wRuns: Uint16Array; wWkts: Uint8Array; wInn: Uint8Array; wTeam: Uint8Array; wOpp: Uint8Array;
  /** rows of each player, by format: start offsets into bRows / wRows */
  bRows: Uint32Array; bAt: Uint32Array; wRows: Uint32Array; wAt: Uint32Array;
  /** matches a player was picked for without batting or bowling: start offsets into aRows, which index aM */
  aM: Uint16Array; aRows: Uint32Array; aAt: Uint32Array;
}

const DAY0 = Date.UTC(1877, 0, 1);
export const dateOf = (day: number) => new Date(DAY0 + day * 864e5);

export function decode(buf: ArrayBuffer): Data {
  const hl = new DataView(buf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { cols: [string, string, number, number][]; teams: string[]; countries: string[]; players: [string, number, number, 0 | 1 | 2][] };
  const col: Record<string, Uint8Array | Uint16Array | Int16Array> = {};
  for (const [n, t, off, len] of h.cols) {
    const at = 4 + hl + off;
    col[n] = t === 'u1' ? new Uint8Array(buf, at, len) : t === 'u2' ? new Uint16Array(buf, at, len) : new Int16Array(buf, at, len);
  }
  const u1 = (n: string) => col[n] as Uint8Array;
  const u2 = (n: string) => col[n] as Uint16Array;
  const mDay = u2('mDay');
  const mYear = Uint16Array.from(mDay, (d) => dateOf(d).getUTCFullYear());
  const mT1 = u1('mT1'), mT2 = u1('mT2');
  const split = (m: Uint16Array, info: Uint8Array) => {
    const n = m.length, inn = new Uint8Array(n), out = new Uint8Array(n), team = new Uint8Array(n), opp = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const s = (info[i] >> 2) & 1;
      inn[i] = (info[i] & 3) + 1; out[i] = (info[i] >> 3) & 1;
      team[i] = s ? mT2[m[i]] : mT1[m[i]]; opp[i] = s ? mT1[m[i]] : mT2[m[i]];
    }
    return { inn, out, team, opp };
  };
  const bM = u2('bM'), wM = u2('wM'), b = split(bM, u1('bInfo')), w = split(wM, u1('wInfo'));
  const players = h.players.map(([name, team, born, type], id): Player => ({ id, name: name || 'Name not recorded', team, born, type }));
  const group = (pid: Uint16Array) => {
    const at = new Uint32Array(players.length + 1), rows = new Uint32Array(pid.length);
    for (const p of pid) at[p + 1]++;
    for (let i = 0; i < players.length; i++) at[i + 1] += at[i];
    const next = at.slice();
    for (let i = 0; i < pid.length; i++) rows[next[pid[i]]++] = i;
    return { at, rows };
  };
  const gb = group(u2('bPid')), gw = group(u2('wPid')), ga = group(u2('aPid'));
  return {
    teams: h.teams, countries: ['', ...h.countries], players,
    nM: mDay.length, mFmt: u1('mFmt'), mDay, mYear, mT1, mT2, mWin: u1('mWin'), mHost: u1('mHost'),
    nB: bM.length, bM, bPid: u2('bPid'), bPos: u1('bPos'), bRuns: u2('bRuns'), bBalls: col.bBalls as Int16Array, b4: u1('b4'), b6: u1('b6'), bInn: b.inn, bOut: b.out, bTeam: b.team, bOpp: b.opp,
    nW: wM.length, wM, wPid: u2('wPid'), wBalls: u2('wBalls'), wMdn: u1('wMdn'), wRuns: u2('wRuns'), wWkts: u1('wWkts'), wInn: w.inn, wTeam: w.team, wOpp: w.opp,
    bRows: gb.rows, bAt: gb.at, wRows: gw.rows, wAt: gw.at, aM: u2('aM'), aRows: ga.rows, aAt: ga.at,
  };
}

/** Row numbers of one player in one format, in date order. */
export function rowsOf(d: Data, pid: number, fmt: Fmt, kind: 'bat' | 'bowl'): number[] {
  const at = kind === 'bat' ? d.bAt : d.wAt, rows = kind === 'bat' ? d.bRows : d.wRows, m = kind === 'bat' ? d.bM : d.wM;
  const out: number[] = [];
  for (let k = at[pid]; k < at[pid + 1]; k++) if (d.mFmt[m[rows[k]]] === fmt) out.push(rows[k]);
  return out;
}

/** Every match a player was picked for in one format, in date order, whether or not they batted or bowled: the count the record books use. */
export function matchesOf(d: Data, pid: number, fmt: Fmt): number[] {
  const s = new Set<number>(), add = (m: number) => { if (d.mFmt[m] === fmt) s.add(m); };
  for (let k = d.bAt[pid]; k < d.bAt[pid + 1]; k++) add(d.bM[d.bRows[k]]);
  for (let k = d.wAt[pid]; k < d.wAt[pid + 1]; k++) add(d.wM[d.wRows[k]]);
  for (let k = d.aAt[pid]; k < d.aAt[pid + 1]; k++) add(d.aM[d.aRows[k]]);
  return [...s].sort((a, b) => d.mDay[a] - d.mDay[b] || a - b);
}
