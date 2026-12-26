/**
 * Auto-layout: a layered drawing (Sugiyama style). Loops are opened, steps go into layers along the
 * flow, long arrows get a slot in every layer they pass, layers are reordered to undo crossings, and
 * steps are pulled level with what they connect to. Groups are laid out from the inside out.
 */
import { ancestors, hiddenBy } from './graph';
import { CARD, GROUP_HEAD, nodeBox } from './measure';
import { textWidth } from './text';
import type { Flow, ID, Pt } from './types';
import { values } from './types';
import { patchGroup } from './ops';

export type LayoutKind = 'right' | 'down' | 'lanes';

interface Item {
  id: string;
  /** Along the flow, and across it. */
  len: number;
  wid: number;
  layer: number;
  dummy?: boolean;
  pos: number;
}
interface Link {
  from: string;
  to: string;
  id: ID;
  gap: number;
  /** A reference: only a link to look at, so it does not say what comes first. */
  aside: boolean;
}
interface Placed {
  /** Top-left along and across the flow. */
  at: Map<string, { a: number; c: number }>;
  len: number;
  wid: number;
  via: Map<ID, { a: number; c: number }[]>;
  /** The way out of, or into, this group for arrows that cross its border. */
  doors: Map<ID, { a: number; c: number }[]>;
  /** Arrows that go back against the flow at this level. */
  back: Set<ID>;
}
/** An arrow with one end in this group. */
interface Door {
  id: ID;
  item: string;
  out: boolean;
}

const ACROSS = 34;
const ALONG = 84;

function openLoops(ids: string[], links: Link[]): Link[] {
  const out = new Map<string, Link[]>();
  for (const l of [...links].sort((a, b) => +a.aside - +b.aside)) (out.get(l.from) ?? out.set(l.from, []).get(l.from)!).push(l);
  const state = new Map<string, 1 | 2>();
  const flipped = new Set<Link>();
  const entered = new Set(links.filter((l) => !l.aside).map((l) => l.to));
  // Start where nothing comes in, so the loop is opened at the arrow going back.
  for (const root of [...ids.filter((i) => !entered.has(i)), ...ids]) {
    if (state.has(root)) continue;
    const stack: { id: string; i: number }[] = [{ id: root, i: 0 }];
    state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const l = out.get(top.id)?.[top.i++];
      if (!l) {
        state.set(top.id, 2);
        stack.pop();
      } else if (state.get(l.to) === 1) flipped.add(l);
      else if (!state.has(l.to)) {
        state.set(l.to, 1);
        stack.push({ id: l.to, i: 0 });
      }
    }
  }
  return links.map((l) => (flipped.has(l) ? { ...l, from: l.to, to: l.from } : l));
}

function layers(ids: string[], links: Link[]): Map<string, number> {
  const into = new Map<string, number>(ids.map((i) => [i, 0]));
  for (const l of links) into.set(l.to, into.get(l.to)! + 1);
  const next = new Map<string, Link[]>();
  for (const l of links) (next.get(l.from) ?? next.set(l.from, []).get(l.from)!).push(l);
  const layer = new Map<string, number>(ids.map((i) => [i, 0]));
  const queue = ids.filter((i) => !into.get(i));
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const l of next.get(id) ?? []) {
      layer.set(l.to, Math.max(layer.get(l.to)!, layer.get(id)! + 1));
      into.set(l.to, into.get(l.to)! - 1);
      if (!into.get(l.to)) queue.push(l.to);
    }
  }
  // A source sits next to what it feeds, not at the far start.
  for (const id of order.reverse()) {
    const to = next.get(id);
    if (to?.length && !links.some((l) => l.to === id)) layer.set(id, Math.min(...to.map((l) => layer.get(l.to)!)) - 1);
  }
  return layer;
}

/** `startOrder` breaks ties, so a tidy-up keeps roughly what was above what. */
function layered(boxes: { id: string; len: number; wid: number }[], links0: Link[], doors: Door[] = []): Placed {
  const at: Placed['at'] = new Map();
  const via: Placed['via'] = new Map();
  const doorVia: Placed['doors'] = new Map();
  const back: Placed['back'] = new Set();
  if (!boxes.length) return { at, len: 0, wid: 0, via, doors: doorVia, back };
  const ids = boxes.map((b) => b.id);
  const known = new Set(ids);
  const links = openLoops(ids, links0.filter((l) => l.from !== l.to && known.has(l.from) && known.has(l.to)));
  const linked = new Set([...links.flatMap((l) => [l.from, l.to]), ...doors.map((d) => d.item)]);
  const loose = boxes.filter((b) => !linked.has(b.id));
  const main = boxes.filter((b) => linked.has(b.id));

  const layerOf = layers(main.map((b) => b.id), links);
  const items = new Map<string, Item>(main.map((b) => [b.id, { ...b, layer: layerOf.get(b.id)!, pos: 0 }]));
  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  const join = (a: string, b: string) => {
    (down.get(a) ?? down.set(a, []).get(a)!).push(b);
    (up.get(b) ?? up.set(b, []).get(b)!).push(a);
  };
  const chains = new Map<ID, string[]>();
  const gaps: number[] = [];
  for (const l of links) {
    const [a, b] = [items.get(l.from)!, items.get(l.to)!];
    gaps[a.layer] = Math.max(gaps[a.layer] ?? ALONG, l.gap);
    let prev = a.id;
    const chain: string[] = [];
    for (let y = a.layer + 1; y < b.layer; y++) {
      const id = `·${l.id}·${y}`;
      items.set(id, { id, len: 0, wid: 10, layer: y, dummy: true, pos: 0 });
      chain.push(id);
      join(prev, id);
      prev = id;
    }
    join(prev, b.id);
    if (chain.length) chains.set(l.id, chain);
  }
  // An arrow that leaves the group, or comes in, keeps a clear path past the steps between it and the border.
  const last = Math.max(0, ...layerOf.values());
  const doorChains = new Map<ID, string[]>();
  for (const d of doors) {
    const it = items.get(d.item);
    if (!it) continue;
    const chain: string[] = [];
    for (let y = d.out ? it.layer + 1 : it.layer - 1; d.out ? y <= last : y >= 0; y += d.out ? 1 : -1) {
      const id = `·door·${d.id}·${y}`;
      items.set(id, { id, len: 0, wid: 10, layer: y, dummy: true, pos: 0 });
      const near = chain[chain.length - 1] ?? d.item;
      if (d.out) join(near, id);
      else join(id, near);
      chain.push(id);
    }
    if (chain.length) doorChains.set(d.id, d.out ? chain : chain.reverse());
  }

  const rows: Item[][] = [];
  for (const it of items.values()) (rows[it.layer] ??= []).push(it);
  const index = new Map<string, number>();
  const renumber = (row: Item[]) => row.forEach((it, i) => index.set(it.id, i));
  rows.forEach(renumber);
  const crossings = () => {
    let n = 0;
    for (const row of rows.slice(0, -1)) {
      const ends = row.flatMap((it) => (down.get(it.id) ?? []).map((d) => index.get(d)!).sort((a, b) => a - b));
      for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (ends[i] > ends[j]) n++;
    }
    return n;
  };
  const small = items.size < 1500;
  let best = rows.map((r) => [...r]);
  let fewest = small ? crossings() : Infinity;
  for (let sweep = 0; sweep < (small ? 16 : 4) && fewest > 0; sweep++) {
    const downward = sweep % 2 === 0;
    const order = downward ? rows : [...rows].reverse();
    for (const row of order) {
      const mean = new Map(
        row.map((it, i) => {
          const near = (downward ? up : down).get(it.id);
          return [it.id, near?.length ? near.reduce((s, x) => s + index.get(x)!, 0) / near.length : i];
        }),
      );
      row.sort((a, b) => mean.get(a.id)! - mean.get(b.id)!);
      renumber(row);
    }
    const n = small ? crossings() : 0;
    if (n < fewest) {
      fewest = n;
      best = rows.map((r) => [...r]);
    }
  }
  best.forEach((r, i) => {
    rows[i] = r;
    renumber(r);
  });

  // Across the flow: start packed, then pull each item level with its neighbours, keeping the gaps.
  const space = (a: Item, b: Item) => (a.wid + b.wid) / 2 + (a.dummy && b.dummy ? 14 : a.dummy || b.dummy ? 22 : ACROSS);
  for (const row of rows) {
    let c = 0;
    row.forEach((it, i) => {
      if (i) c += space(row[i - 1], it);
      it.pos = c;
    });
    const mid = c / 2;
    for (const it of row) it.pos -= mid;
  }
  for (let pass = 0; pass < 24; pass++) {
    const downward = pass % 2 === 0;
    for (const row of downward ? rows : [...rows].reverse()) {
      const want = row.map((it) => {
        const near = pass > 15 ? [...(up.get(it.id) ?? []), ...(down.get(it.id) ?? [])] : (downward ? up : down).get(it.id);
        if (!near?.length) return it.pos;
        const p = near.map((x) => items.get(x)!.pos).sort((a, b) => a - b);
        const m = p.length >> 1;
        return p.length % 2 ? p[m] : (p[m - 1] + p[m]) / 2;
      });
      settle(row, want, space);
    }
  }

  let a = 0;
  let low = Infinity;
  let high = -Infinity;
  const band: { a: number; len: number }[] = [];
  rows.forEach((row, i) => {
    const len = Math.max(...row.map((it) => it.len));
    band[i] = { a, len };
    for (const it of row) {
      if (!it.dummy) at.set(it.id, { a: a + (len - it.len > 240 ? 0 : (len - it.len) / 2), c: it.pos - it.wid / 2 });
      low = Math.min(low, it.pos - it.wid / 2);
      high = Math.max(high, it.pos + it.wid / 2);
    }
    a += len + (gaps[i] ?? ALONG);
  });
  const lastBand = band[band.length - 1];
  let len = rows.length ? lastBand.a + lastBand.len : 0;
  if (!rows.length) low = high = 0;
  for (const p of at.values()) p.c -= low;
  const along = (chain: string[]) => chain.flatMap((d) => {
    const it = items.get(d)!;
    const b = band[it.layer];
    return [{ a: b.a, c: it.pos - low }, { a: b.a + b.len, c: it.pos - low }];
  });
  const given = new Map(links0.map((l) => [l.id, l.from]));
  for (const l of links) if (given.get(l.id) !== l.from) back.add(l.id);
  for (const [id, chain] of chains) if (!back.has(id)) via.set(id, along(chain));
  for (const [id, chain] of doorChains) doorVia.set(id, along(chain));
  let wid = high - low;

  // Steps with no arrows go in rows underneath, about as wide as the rest.
  if (loose.length) {
    const limit = Math.max(len, 900);
    let x = 0;
    let c = wid ? wid + ACROSS * 2 : 0;
    let tall = 0;
    for (const b of loose) {
      if (x && x + b.len > limit) {
        x = 0;
        c += tall + ACROSS;
        tall = 0;
      }
      at.set(b.id, { a: x, c });
      x += b.len + ACROSS;
      len = Math.max(len, x - ACROSS);
      tall = Math.max(tall, b.wid);
    }
    wid = c + tall;
  }
  return { at, len, wid, via, doors: doorVia, back };
}

/** Closest positions to `want` that keep the order and the gaps (pool adjacent violators). */
function settle(row: Item[], want: number[], space: (a: Item, b: Item) => number): void {
  const off: number[] = [];
  row.forEach((it, i) => (off[i] = i ? off[i - 1] + space(row[i - 1], it) : 0));
  const blocks: { sum: number; n: number }[] = [];
  row.forEach((_, i) => {
    let b = { sum: want[i] - off[i], n: 1 };
    while (blocks.length && blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n > b.sum / b.n) {
      const p = blocks.pop()!;
      b = { sum: p.sum + b.sum, n: p.n + b.n };
    }
    blocks.push(b);
  });
  let i = 0;
  for (const b of blocks) for (let k = 0; k < b.n; k++, i++) row[i].pos = b.sum / b.n + off[i];
}

const PAD = 28;

export function autoLayout(flow: Flow, kind: LayoutKind): Flow {
  const down = kind === 'down';
  const nodes = { ...flow.nodes };
  let f = flow;
  // Ports follow the direction of the flow; ones the person put on another side stay there.
  const ports = { ...flow.ports };
  for (const p of values(ports)) {
    const side = down ? (p.side === 'left' ? 'top' : p.side === 'right' ? 'bottom' : p.side) : p.side === 'top' ? 'left' : p.side === 'bottom' ? 'right' : p.side;
    if (side !== p.side) ports[p.id] = { ...p, side };
  }
  f = { ...f, ports };

  const visible = values(f.nodes).filter((n) => !hiddenBy(f, n.groupId));
  const size = new Map<string, { w: number; h: number }>();
  for (const n of visible) {
    const b = nodeBox(f, n);
    size.set(n.id, { w: b.w, h: b.h });
  }
  for (const g of values(f.groups)) if (g.collapsed) size.set(g.id, { ...CARD });

  const origin = topLeft(flow);
  const viaOf = new Map<ID, Pt[]>();
  /** The pieces of an arrow's path through the groups it leaves and enters, from the outermost group in. */
  const waysOut = new Map<ID, Pt[][]>();
  const waysIn = new Map<ID, Pt[][]>();
  const back = new Set<ID>();
  const place = new Map<string, Pt>();
  const links = values(f.edges).map((e) => ({ e, gap: Math.max(ALONG, (down ? 0 : textWidth(e.label, { size: 11 })) + 56), aside: e.category === 'reference' }));
  /** Whoever stands for a step at a given level: itself, or the group around it there. */
  const standIn = (nodeId: ID, level: ID | null): string | null => {
    const n = f.nodes[nodeId];
    if (n.groupId === level) return n.id;
    for (const g of ancestors(f, n.groupId)) if (g.parentId === level) return g.id;
    return null;
  };
  const lift = (level: ID | null): Link[] =>
    links.flatMap(({ e, gap, aside }) => {
      const [a, b] = [standIn(e.from, level), standIn(e.to, level)];
      return a && b && a !== b ? [{ from: a, to: b, id: e.id, gap, aside }] : [];
    });
  const inOrder = <T extends { x: number; y: number }>(l: T[]) => l.sort((a, b) => (down ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
  const dims = (id: string) => {
    const s = size.get(id)!;
    return { id, len: down ? s.h : s.w, wid: down ? s.w : s.h };
  };
  const kids = (level: ID | null) => inOrder([...visible.filter((n) => n.groupId === level), ...values(f.groups).filter((g) => g.parentId === level && size.has(g.id))]).map((x) => dims(x.id));

  const within = (nodeId: ID, group: string) => ancestors(f, f.nodes[nodeId].groupId).some((g) => g.id === group);

  const inner = new Map<string, Placed>();
  const doGroup = (id: ID) => {
    for (const g of values(f.groups)) if (g.parentId === id && !g.collapsed) doGroup(g.id);
    const doors = values(f.edges).flatMap((e): Door[] => {
      const [a, b] = [standIn(e.from, id), standIn(e.to, id)];
      return a && !b ? [{ id: e.id, item: a, out: true }] : b && !a ? [{ id: e.id, item: b, out: false }] : [];
    });
    const p = layered(kids(id), lift(id), doors);
    inner.set(id, p);
    const [w, h] = down ? [p.wid, p.len] : [p.len, p.wid];
    size.set(id, { w: Math.max(w, 180) + PAD * 2, h: Math.max(h, 40) + PAD * 2 + GROUP_HEAD });
  };
  const roots = values(f.groups).filter((g) => !g.parentId && !g.collapsed);

  const settleInside = (id: ID, x: number, y: number) => {
    place.set(id, { x, y });
    const p = inner.get(id);
    if (p) spread(p, x + PAD, y + PAD + GROUP_HEAD);
  };
  const spread = (p: Placed, x0: number, y0: number) => {
    const xy = (a: number, c: number): Pt => (down ? { x: x0 + c, y: y0 + a } : { x: x0 + a, y: y0 + c });
    for (const [id, { a, c }] of p.at) {
      const q = xy(a, c);
      settleInside(id, Math.round(q.x), Math.round(q.y));
    }
    for (const [id, pts] of p.via) viaOf.set(id, pts.map(({ a, c }) => xy(a, c)));
    for (const id of p.back) back.add(id);
    for (const [id, pts] of p.doors) {
      const e = f.edges[id];
      const ways = [...p.at.keys()].some((k) => k === e.from || within(e.from, k)) ? waysOut : waysIn;
      ways.set(id, [...(ways.get(id) ?? []), pts.map(({ a, c }) => xy(a, c))]);
    }
  };

  if (kind === 'lanes' && roots.length) {
    // One lane per top-level group, all sharing the same columns, so time reads left to right across lanes.
    for (const g of roots) for (const k of values(f.groups)) if (k.parentId === g.id && !k.collapsed) doGroup(k.id);
    const lanes: { id: ID | null; items: ReturnType<typeof dims>[] }[] = [
      { id: null, items: kids(null) },
      ...inOrder([...roots]).map((g) => ({ id: g.id as ID | null, items: kids(g.id) })),
    ];
    const laneOf = new Map(lanes.flatMap((l) => l.items.map((i) => [i.id, l.id] as const)));
    const unit = (nodeId: ID): string | null => {
      for (let id: string | null = nodeId; id; ) {
        if (laneOf.has(id)) return id;
        id = f.nodes[id]?.groupId ?? f.groups[id]?.parentId ?? null;
      }
      return null;
    };
    const across = links.flatMap(({ e, gap, aside }) => {
      const [a, b] = [unit(e.from), unit(e.to)];
      return a && b && a !== b ? [{ from: a, to: b, id: e.id, gap, aside }] : [];
    });
    const all = lanes.flatMap((l) => l.items);
    const ids = all.map((i) => i.id);
    const col = layers(ids, openLoops(ids, across));
    // Groups that are not above each other yet become lanes in the order in which they come into the flow.
    const spans = inOrder(roots.map((g) => ({ ...g })));
    if (spans.some((g, i) => i && g.y < spans[i - 1].y + spans[i - 1].h)) {
      const first = (l: (typeof lanes)[number]) => (l.id ? Math.min(...l.items.map((i) => col.get(i.id)!)) : -Infinity);
      const starts = new Map(lanes.map((l) => [l, first(l)]));
      lanes.sort((a, b) => (starts.get(a) === starts.get(b) ? 0 : starts.get(a)! < starts.get(b)! ? -1 : 1));
    }
    const min = Math.min(0, ...col.values());
    const width: number[] = [];
    for (const i of all) width[col.get(i.id)! - min] = Math.max(width[col.get(i.id)! - min] ?? 0, i.len);
    const xs: number[] = [];
    const gap = Math.max(ALONG, ...across.map((l) => l.gap));
    for (let i = 0, x = 0; i < width.length; i++) {
      xs[i] = x;
      x += (width[i] ?? 0) + (width[i] ? gap : 0);
    }
    const column = (id: string) => col.get(id)! - min;
    /** Arrows that would run behind a step of their own lane go underneath it instead. */
    const under = across.filter((l) => laneOf.get(l.from) === laneOf.get(l.to) && all.some((i) => laneOf.get(i.id) === laneOf.get(l.from) && column(i.id) > column(l.from) && column(i.id) < column(l.to)));
    const total = all.length ? Math.max(...all.map((i) => xs[col.get(i.id)! - min] + i.len)) : 180;
    let y = origin.y;
    for (const lane of lanes) {
      if (!lane.items.length && !lane.id) continue;
      const stacks = new Map<number, number>();
      const top = y + (lane.id ? GROUP_HEAD + PAD : 0);
      let tall = 40;
      for (const i of lane.items) {
        const c = col.get(i.id)! - min;
        const at = stacks.get(c) ?? 0;
        settleInside(i.id, Math.round(origin.x + PAD + xs[c] + (width[c] - i.len) / 2), Math.round(top + at));
        stacks.set(c, at + i.wid + ACROSS);
        tall = Math.max(tall, at + i.wid);
      }
      // A single step in a column sits in the middle of the lane.
      for (const i of lane.items) {
        const c = col.get(i.id)! - min;
        const free = tall - (stacks.get(c)! - ACROSS);
        if (free > 1) shift(i.id, Math.round(free / 2));
      }
      for (const l of under.filter((u) => laneOf.get(u.from) === lane.id)) {
        tall += 26;
        const [c0, c1] = [column(l.from) + 1, column(l.to) - 1];
        viaOf.set(l.id, [{ x: origin.x + PAD + xs[c0], y: top + tall }, { x: origin.x + PAD + xs[c1] + (width[c1] ?? 0), y: top + tall }]);
      }
      if (lane.id) {
        place.set(lane.id, { x: origin.x, y });
        size.set(lane.id, { w: total + PAD * 2, h: tall + PAD * 2 + GROUP_HEAD });
        y += tall + PAD * 2 + GROUP_HEAD + 12;
      } else y += tall + ACROSS;
    }
    // An arrow back to another lane runs between the lanes.
    for (const l of across) {
      const [a, b] = [laneOf.get(l.from), laneOf.get(l.to)];
      if (!a || !b || a === b || column(l.from) <= column(l.to)) continue;
      const above = place.get(b)!.y < place.get(a)!.y;
      viaOf.set(l.id, [{ x: origin.x, y: place.get(a)!.y + (above ? -6 : size.get(a)!.h + 6) }]);
    }
  } else {
    for (const g of roots) doGroup(g.id);
    spread(layered(kids(null), lift(null)), origin.x, origin.y);
    for (const id of new Set([...waysOut.keys(), ...waysIn.keys()])) {
      if (back.has(id)) continue;
      viaOf.set(id, [...(waysOut.get(id) ?? []).reverse().flat(), ...(viaOf.get(id) ?? []), ...(waysIn.get(id) ?? []).flat()]);
    }
  }

  function shift(id: string, dy: number) {
    const inside = new Set([id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const x of [...visible.map((n) => [n.id, n.groupId] as const), ...values(f.groups).map((g) => [g.id, g.parentId] as const)]) {
        if (x[1] && inside.has(x[1]) && !inside.has(x[0])) grew = !!inside.add(x[0]);
      }
    }
    for (const x of inside) {
      const p = place.get(x);
      if (p) place.set(x, { x: p.x, y: p.y + dy });
    }
  }

  // Steps folded away keep their place relative to their collapsed group.
  for (const n of values(f.nodes)) {
    const p = place.get(n.id);
    if (p) nodes[n.id] = { ...n, x: p.x, y: p.y };
    else {
      const g = hiddenBy(f, n.groupId);
      const q = g && place.get(g.id);
      if (g && q) nodes[n.id] = { ...n, x: n.x + q.x - g.x, y: n.y + q.y - g.y };
    }
  }
  const edges = Object.fromEntries(values(f.edges).map((e) => [e.id, e.via || viaOf.has(e.id) ? { ...e, via: viaOf.get(e.id) } : e]));
  let out: Flow = { ...f, nodes, edges };
  for (const g of values(f.groups)) {
    const p = place.get(g.id);
    const s = size.get(g.id);
    if (p && s) out = patchGroup(out, g.id, { x: p.x, y: p.y, ...(g.collapsed ? {} : { w: Math.round(s.w), h: Math.round(s.h) }) });
    else {
      const h = hiddenBy(f, g.parentId);
      const q = h && place.get(h.id);
      if (h && q) out = patchGroup(out, g.id, { x: g.x + q.x - h.x, y: g.y + q.y - h.y });
    }
  }
  return out;
}

function topLeft(flow: Flow): Pt {
  const all = [...values(flow.nodes), ...values(flow.groups)];
  return all.length ? { x: Math.round(Math.min(...all.map((n) => n.x))), y: Math.round(Math.min(...all.map((n) => n.y))) } : { x: 0, y: 0 };
}
