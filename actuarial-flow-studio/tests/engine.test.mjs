/** The editor's engine: graph changes, arrows, layout, variables, files and exports. Run with `npm test`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './load.mjs';

const [ops, scn, measure, layout, vars, formula, lintM, diffM, file, text, xl, tpl, graph, finder, guide, example] = await load(
  'ops.ts', 'scene.ts', 'measure.ts', 'layout.ts', 'variables.ts', 'formula.ts', 'lint.ts', 'diff.ts', 'file.ts', 'export/text.ts', 'export/excel.ts', 'templates.ts', 'graph.ts', 'find.ts', 'guide/content.ts', 'guide/example.ts',
);
const V = (o) => Object.values(o);
const byTitle = (f, t) => V(f.nodes).find((n) => n.title === t);

/** Steps a, b, c… in a row. */
function row(...names) {
  let f = ops.newFlow('Test');
  names.forEach((title, i) => { f = ops.addNode(f, ops.makeNode('process', { x: i * 300, y: 0 }, { title })); });
  return { f, id: Object.fromEntries(V(f.nodes).map((n) => [n.title, n.id])) };
}
const link = (f, a, b, patch) => {
  const out = graph.portsOf(f, a).find((p) => p.dir === 'out').id;
  return ops.connect(f, out, graph.portsOf(f, b).find((p) => p.dir === 'in').id, patch).flow;
};
const overlapping = (f) => {
  const s = scn.scene(f);
  const boxes = [...s.nodes.map((n) => [n.title, measure.nodeBox(f, n)]), ...s.cards.map((g) => [g.title, measure.groupBox(g)])];
  return boxes.flatMap(([a, x], i) => boxes.slice(i + 1).filter(([, y]) => measure.overlaps(x, y)).map(([b]) => `${a} / ${b}`));
};
const outside = (f) => V(f.nodes).filter((n) => {
  const g = n.groupId && f.groups[n.groupId];
  if (!g || g.collapsed) return false;
  const b = measure.nodeBox(f, n);
  return b.x < g.x || b.y < g.y || b.x + b.w > g.x + g.w || b.y + b.h > g.y + g.h;
}).map((n) => n.title);

test('formulas: order, functions, errors, and nothing runs as code', () => {
  const calc = (s, env = {}) => formula.evaluate(formula.parse(s), (n) => env[n]);
  assert.equal(calc('= 1 + 2 * 3'), 7);
  assert.equal(calc('-2 ^ 2'), -4);
  assert.equal(calc('2 ^ 3 ^ 2'), 512);
  assert.equal(calc('2 ^ -1'), 0.5);
  assert.equal(calc('50% * 200'), 100);
  assert.equal(calc('if(a > 65, 1.2, 1)', { a: 70 }), 1.2);
  assert.equal(calc('if(0, 1 / 0, 5)'), 5);
  assert.equal(calc('round(2.345, 2) + max(1, 2, 3)'), 5.35);
  assert.equal(calc('ultimate × 2 ÷ 4 − 1', { ultimate: 10 }), 4);
  for (const bad of ['', '1 +', '(1', 'nope(1)', '1 2', 'a.b[0]', 'min()', '(('.repeat(500)]) assert.throws(() => formula.parse(bad), Error, bad);
  assert.throws(() => calc('1 / 0'), /zero/);
  assert.equal(formula.isKey('constructor'), false);
});

test('grouping keeps nesting, ungrouping gives it back, deleting takes the contents', () => {
  const { f, id } = row('a', 'b', 'c');
  const g1 = ops.group(f, [id.a, id.b]);
  const g2 = ops.group(g1.flow, [g1.id, id.c]);
  assert.equal(g2.flow.groups[g1.id].parentId, g2.id);
  assert.equal(g2.flow.nodes[id.a].groupId, g1.id);
  assert.deepEqual(outside(g2.flow), []);
  const back = ops.ungroup(g2.flow, g2.id).flow;
  assert.equal(back.groups[g1.id].parentId, null);
  assert.equal(back.nodes[id.c].groupId, null);
  assert.equal(V(ops.remove(g2.flow, [g2.id]).nodes).length, 0);
});

test('moving a group moves everything in it, and a drop changes who belongs', () => {
  const { f, id } = row('a', 'b');
  const g = ops.group(f, [id.a]);
  const moved = ops.moveBy(g.flow, ops.movable(g.flow, [g.id]), 0, 500);
  assert.equal(moved.nodes[id.a].y, 500);
  assert.equal(moved.nodes[id.b].y, 0);
  const { x, y } = g.flow.groups[g.id];
  const into = ops.reparent(ops.patchNodes(g.flow, [id.b], { x: x + 10, y: y + 60 }), [id.b]);
  assert.equal(into.nodes[id.b].groupId, g.id);
  assert.equal(ops.reparent(ops.patchNodes(into, [id.b], { x: 2000 }), [id.b]).nodes[id.b].groupId, null);
});

test('a folded group hides its steps and takes over their arrows', () => {
  let { f, id } = row('a', 'b', 'c', 'd');
  f = link(link(link(f, id.a, id.b), id.b, id.c), id.c, id.d);
  const g = ops.group(f, [id.b, id.c]);
  const s = scn.scene(ops.patchGroup(g.flow, g.id, { collapsed: true }));
  assert.deepEqual(s.nodes.map((n) => n.title), ['a', 'd']);
  assert.deepEqual(s.edges.map((e) => [e.from === g.id, e.to === g.id]), [[false, true], [true, false]]);
});

test('several arrows between the same two steps never share a path', () => {
  for (const routing of ['bezier', 'orthogonal', 'straight']) {
    let { f, id } = row('a', 'b');
    for (let i = 0; i < 4; i++) f = link(f, id.a, id.b, { routing });
    f = link(f, id.b, id.a, { routing });
    const e = scn.scene(f).edges;
    assert.equal(new Set(e.map((x) => x.d)).size, 5, routing);
    for (const [i, x] of e.entries()) for (const y of e.slice(i + 1)) assert.ok(Math.hypot(x.mid.x - y.mid.x, x.mid.y - y.mid.y) > 6, `${routing} middles apart`);
  }
});

test('auto-layout: no overlaps, everything in its group, arrows point forward', () => {
  for (const t of tpl.TEMPLATES) {
    for (const kind of ['right', 'down', 'lanes']) {
      const f = layout.autoLayout(t.make(), kind);
      assert.deepEqual(overlapping(f), [], `${t.name} ${kind}`);
      assert.deepEqual(outside(f), [], `${t.name} ${kind}`);
    }
  }
  let { f, id } = row('d', 'c', 'b', 'a');
  f = link(link(link(link(f, id.a, id.b), id.b, id.c), id.c, id.d), id.d, id.a);
  const r = layout.autoLayout(f, 'right');
  assert.ok(new Set(V(r.nodes).map((n) => n.x)).size === 4, 'a loop still becomes a row');
  // Folded, then tidied, then opened: what was inside is still inside.
  const g = ops.group(f, [id.b, id.c]);
  const folded = layout.autoLayout(ops.patchGroup(g.flow, g.id, { collapsed: true }), 'right');
  assert.deepEqual(outside(ops.patchGroup(folded, g.id, { collapsed: false })), []);
});

test('auto-layout copes with a large random flowchart', () => {
  let f = ops.newFlow('Big');
  let seed = 7;
  const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 300; i++) f = ops.addNode(f, ops.makeNode('process', { x: rnd(900), y: rnd(900) }, { title: `s${i}` }));
  const ids = Object.keys(f.nodes);
  for (let i = 0; i < 420; i++) f = link(f, ids[rnd(300)], ids[rnd(300)]);
  for (let i = 0; i < 6; i++) f = ops.group(f, ids.slice(i * 20, i * 20 + 12)).flow;
  const t = Date.now();
  const r = layout.autoLayout(f, 'right');
  assert.ok(Date.now() - t < 4000, `${Date.now() - t} ms`);
  assert.deepEqual(overlapping(r), []);
  assert.deepEqual(outside(r), []);
});

test('align and space out', () => {
  let { f, id } = row('a', 'b', 'c');
  f = ops.patchNodes(f, [id.b], { x: 260, y: 90 });
  assert.equal(new Set(V(ops.align(f, Object.values(id), 'top').nodes).map((n) => n.y)).size, 1);
  const s = ops.distribute(f, Object.values(id), 'h');
  assert.equal(s.nodes[id.b].x - s.nodes[id.a].x, s.nodes[id.c].x - s.nodes[id.b].x);
});

const rater = () => tpl.TEMPLATES.find((t) => t.id === 'rater').make();
const key = (f, k) => V(f.variables).find((v) => v.key === k);

test('variables: worked-out values, what-if, and what they touch', () => {
  const f = rater();
  const live = vars.evaluateAll(f);
  const ult = live.get(key(f, 'ultimate_loss').id);
  assert.ok(Math.abs(ult.n - 5_670_000) < 1e-6);
  const lr = (5_670_000 * 1.05 ** 2) / (8_500_000 * 1.06);
  assert.ok(Math.abs(live.get(key(f, 'indicated_change').id).n - (lr / 0.67 - 1)) < 1e-12);
  const s = vars.runSandbox(f, { [key(f, 'ldf_12_ult').id]: '1.5' });
  assert.deepEqual([...s.changed].map((id) => f.variables[id].key).sort(), ['base_lr', 'ibnr', 'indicated_change', 'ldf_12_ult', 'ultimate_loss']);
  assert.ok(s.nodes.has(byTitle(f, 'Rate indication memo').id));
  assert.ok(!s.nodes.has(byTitle(f, 'On-level premium').id));
});

test('lineage from a variable follows formulas and arrows both ways', () => {
  const f = rater();
  const l = vars.lineage(f, { kind: 'variable', id: key(f, 'rate_change').id });
  const names = (s) => [...s].map((id) => f.nodes[id].title);
  assert.ok(names(l.up).includes('Premium and exposure'));
  assert.ok(names(l.down).includes('Rate indication memo'));
  assert.ok(!l.nodes.has(byTitle(f, 'Trend assumptions').id));
});

test('renaming a key keeps every formula working', () => {
  const a = rater();
  const b = ops.renameKey(a, key(a, 'ultimate_loss').id, 'ult');
  assert.equal(key(b, 'ibnr').formula, '= ult - incurred_loss');
  assert.equal(byTitle(b, 'Ultimate loss').formula, 'ult = incurred_loss * ldf_12_ult');
  assert.deepEqual(vars.usage(b).brokenInVariables, []);
  assert.equal(typeof ops.renameKey(a, key(a, 'ibnr').id, 'base_lr'), 'string');
  assert.equal(typeof ops.renameKey(a, key(a, 'ibnr').id, '1x'), 'string');
});

test('auto-wire adds once, stays in step, and removes what no longer holds', () => {
  const f = rater();
  const one = vars.autoWire(f);
  assert.ok(one.added > 4);
  const two = vars.autoWire(one.flow);
  assert.deepEqual([two.added, two.removed, two.flow === one.flow], [0, 0, true]);
  const less = vars.autoWire(ops.removeVariable(one.flow, key(f, 'ldf_12_ult').id));
  assert.equal(less.removed, 1);
});

test('checks find loops, broken names, unused variables and loose steps', () => {
  assert.deepEqual(lintM.lint(rater()).filter((i) => i.level === 'error'), []);
  let { f, id } = row('a', 'b', 'alone');
  f = link(link(f, id.a, id.b), id.b, id.a);
  f = ops.addVariable(f, { key: 'p_1', formula: '= q_1 + 1' }).flow;
  f = ops.addVariable(f, { key: 'q_1', formula: '= p_1 + missing_one' }).flow;
  f = ops.addVariable(f, { key: 'spare_one', formula: '= 1 +' }).flow;
  f = ops.patchNodes(f, [id.a], { formula: 'x = gone_key * 2' });
  const t = lintM.lint(f).map((i) => i.text).join('\n');
  for (const part of ['p_1 → q_1', 'missing_one', 'gone_key', 'spare_one is not used', 'spare_one: ', '“alone” is not connected', 'Loop: a → b']) assert.ok(t.includes(part), `${part}\n${t}`);
  assert.ok([...vars.evaluateAll(f).values()].every((v) => !v.ok));
});

test('comparing versions: added, changed, removed, and moves do not count', () => {
  const { f, id } = row('a', 'b');
  let g = ops.patchNodes(f, [id.a], { x: 999 });
  assert.equal(diffM.diff(f, g).total, 0);
  g = ops.remove(ops.patchNodes(g, [id.a], { title: 'A' }), [id.b]);
  g = ops.addNode(g, ops.makeNode('note', { x: 0, y: 0 }, { id: 'n_new' }));
  const d = diffM.diff(f, g);
  assert.deepEqual([d.nodes.get(id.a), d.nodes.get(id.b), d.nodes.get('n_new')], ['modified', 'removed', 'added']);
});

test('people: files line up with the team by id, then by name', () => {
  let { f, id } = row('a', 'b');
  f = ops.assign(f, [id.a, id.b], { id: 'u_file', name: 'Asha Rao', role: '' }, true);
  f = ops.assign(f, [id.b], { id: 'u_other', name: 'Ben', role: '' }, true);
  const r = ops.matchPeople(f, [{ id: 't1', name: 'asha rao', role: 'Actuary' }]);
  assert.deepEqual(r.unmatched, ['Ben']);
  assert.deepEqual(r.flow.nodes[id.a].assignees, ['t1']);
  assert.equal(r.flow.people.t1.role, 'Actuary');
  assert.equal(ops.matchPeople(r.flow, [{ id: 't1', name: 'asha rao', role: 'Actuary' }]).flow, r.flow);
  const twins = [{ id: 't1', name: 'Asha Rao', role: '' }, { id: 't2', name: 'Asha Rao', role: '' }];
  assert.deepEqual(ops.matchPeople(f, twins).unmatched.sort(), ['Asha Rao', 'Ben']);
});

test('a file comes back exactly as it was saved', () => {
  for (const t of tpl.TEMPLATES) {
    const f = t.make();
    const { snapshots: _s, app: _a, schemaVersion: _v, ...content } = f;
    f.snapshots = [{ id: 's1', name: 'v1', at: f.meta.createdAt, content }];
    assert.deepEqual(file.parseFlow(file.fileText(f)), JSON.parse(JSON.stringify(f)));
  }
});

test('a damaged or hostile file opens safely or is refused', () => {
  for (const bad of ['', 'x', '[]', '{}', '{"app":"orbit"}', '{"app":"flow-studio","schemaVersion":99}']) assert.throws(() => file.parseFlow(bad), file.NotAFlow);
  const f = file.parseFlow(JSON.stringify({
    app: 'flow-studio', meta: { name: 5 }, people: { p: {} },
    groups: { g1: { parentId: 'g2' }, g2: { parentId: 'g1' }, g3: { parentId: 'g3', x: 'NaN', w: -5 } },
    nodes: { a: { type: 'evil', look: { fill: 'url(javascript:alert(1))', accent: '#12345' }, groupId: 'nope', assignees: ['p', 3], x: 1e99 }, __proto__x: 3, b: null },
    edges: { e1: { from: 'a', to: 'gone' }, e2: { from: 'a', to: 'a', color: 'red;' } }, ports: { q: { nodeId: 'gone' } },
    variables: { v: { key: '1 bad key', sourceId: 'gone' }, w: { key: '1 bad key' } },
  }));
  assert.equal(f.nodes.a.type, 'process');
  assert.deepEqual(f.nodes.a.look, {});
  assert.deepEqual(Object.keys(f.edges), ['e2']);
  assert.equal(new Set(V(f.variables).map((v) => v.key)).size, 2);
  assert.ok(V(f.groups).every((g) => graph.ancestors(f, g.id).length < 4));
  scn.scene(f);
  layout.autoLayout(f, 'right');
  lintM.lint(f);
});

test('files from Actuarial Flow Studio open with their steps, groups, owners and terms', () => {
  const old = JSON.parse(readFileSync(new URL('./fixtures/actuarial-flow-studio.json', import.meta.url), 'utf8'));
  for (const d of old) {
    const f = file.parseFlow(JSON.stringify(d));
    const boxes = d.nodes.filter((n) => ['swimlane', 'subflow'].includes(n.data.kind));
    assert.equal(V(f.groups).length, boxes.length, d.name);
    assert.equal(V(f.nodes).length, d.nodes.length - boxes.length, d.name);
    assert.equal(V(f.edges).length, d.edges.length, d.name);
    assert.deepEqual(outside(f), [], d.name);
    for (const n of d.nodes) {
      const all = JSON.stringify([f.nodes[n.id] ?? f.groups[n.id], f.people]);
      for (const k of ['label', 'formula', 'attachment', 'limit', 'owner', 'reviewer', 'asopNotes', 'methodName', 'description', 'subtitle']) if (n.data[k]) assert.ok(all.includes(JSON.stringify(n.data[k]).slice(1, -1)), `${d.name}: ${n.data.label} lost ${k}`);
    }
    assert.equal(file.parseFlow(JSON.stringify(d)).meta.id, f.meta.id);
  }
});

test('pasting into another flowchart keeps arrows, people and variables by name', () => {
  const f = rater();
  const c = ops.copy(f, [byTitle(f, 'IBNR for the quarter').id, byTitle(f, 'Ultimate loss').id]);
  const other = ops.addVariable(ops.newFlow('Other'), { key: 'ibnr' });
  const r = ops.paste(other.flow, c, { x: 10, y: 10 });
  assert.equal(V(r.flow.nodes).length, 2);
  assert.equal(V(r.flow.edges).length, 1);
  assert.deepEqual(byTitle(r.flow, 'IBNR for the quarter').consumes, [other.id]);
  assert.ok(V(r.flow.nodes).every((n) => !f.nodes[n.id] && n.groupId === null));
});

test('the AI agent spec holds every step, group, port, variable, formula, arrow and instruction', () => {
  let f = rater();
  const who = byTitle(f, 'Claims extract').id;
  f = ops.assign(f, [who], { id: 'u1', name: 'Asha', role: '' }, true);
  const md = text.markdown(f);
  for (const n of V(f.nodes)) for (const s of [n.title, n.formula, n.subtitle, n.aiInstructions, ...n.items.map((i) => i.text)]) assert.ok(md.includes(s), s);
  for (const v of V(f.variables)) assert.ok(md.includes(v.key) && md.includes(v.formula), v.key);
  for (const g of V(f.groups)) assert.ok(md.includes(g.title));
  for (const p of V(f.ports)) assert.ok(md.includes(p.name));
  assert.ok(md.includes('People: Asha'));
  assert.equal((md.split('## Connections')[1].split('##')[0].match(/^\| S/gm) ?? []).length, V(f.edges).length);
});

test('CSV: nothing in it can run as a formula', () => {
  const csv = text.registryCsv(rater());
  assert.ok(csv.includes("'= incurred_loss * ldf_12_ult"));
  assert.ok(!/(^|,)"?[=+@]/m.test(csv));
});

test('Excel and Mermaid are well formed, whatever is typed', () => {
  let f = rater();
  f = ops.patchNodes(f, [byTitle(f, 'Trend assumptions').id], { title: '<b>"A&B"</b> \u0001 ]] | end' });
  f = ops.setLook(f, Object.keys(f.nodes), { line: 'dashed' });
  const bytes = xl.excel(f);
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 3, 4]);
  const m = text.mermaid(f);
  assert.ok(m.startsWith('flowchart LR\n'));
  assert.ok(!m.includes('<b>'));
  assert.equal((m.match(/^ *subgraph /gm) ?? []).length, 3);
});

test('find: names, details, groups, arrows, options, and steps in a folded group', () => {
  let { f, id } = row('Load claims', 'Résumé', 'Letter');
  f = link(f, id['Load claims'], id.Letter, { label: 'Every Friday' });
  f = ops.patchNodes(f, [id.Letter], { notes: 'Ask the broker', status: 'blocked' });
  f = ops.assign(f, [id.Letter], { id: 'u1', name: 'Asha Rao', role: '' }, true);
  const q = (o) => finder.findIn(f, { ...finder.NO_FIND, ...o });
  assert.deepEqual(q({ text: 'CLAIMS' }).map((m) => m.id), [id['Load claims']]);
  assert.deepEqual(q({ text: 'resume' }).map((m) => m.id), [id['Résumé']], 'accents do not matter');
  assert.deepEqual(q({ text: 'broker' }).map((m) => m.id), [id.Letter]);
  assert.equal(q({ text: 'broker', names: true }).length, 0);
  assert.equal(q({ text: 'friday' })[0].id, V(f.edges)[0].id);
  assert.deepEqual(q({ status: 'blocked' }).map((m) => m.id), [id.Letter], 'options work without words');
  assert.deepEqual(q({ person: 'u1' }).map((m) => m.id), [id.Letter]);
  assert.equal(q({}).length, 0);
  const g = ops.group(f, [id.Letter, id['Résumé']]);
  const box = g.flow.groups[g.id];
  const folded = ops.patchGroup(g.flow, box.id, { collapsed: true });
  assert.equal(finder.findIn(folded, { ...finder.NO_FIND, text: 'broker' })[0].within.id, box.id);
});

test('tidy up: a reference back to the start does not decide what comes first', () => {
  let { f, id } = row('A', 'B', 'C');
  f = link(f, id.A, id.B);
  f = link(f, id.B, id.C);
  f = link(f, id.C, id.A, { category: 'reference' });
  // C is stored and drawn first.
  f = { ...f, nodes: { [id.C]: { ...f.nodes[id.C], x: -500, y: -300 }, [id.B]: f.nodes[id.B], [id.A]: f.nodes[id.A] } };
  for (const kind of ['right', 'lanes']) {
    const t = layout.autoLayout(f, kind).nodes;
    assert.ok(t[id.A].x < t[id.B].x && t[id.B].x < t[id.C].x, kind);
  }
});

test('the guide: the example uses every kind of step, arrow and group, and has nothing to check', () => {
  const { done, chapters } = example.lesson();
  assert.equal(new Set(V(done.nodes).map((n) => n.type)).size, 8);
  assert.equal(new Set(V(done.edges).map((e) => e.category)).size, 6);
  assert.equal(new Set(V(done.groups).map((g) => g.kind)).size, 3);
  assert.deepEqual(lintM.lint(done), []);
  assert.deepEqual(overlapping(done), []);
  assert.notEqual(example.exampleFlow().meta.id, example.exampleFlow().meta.id);
  for (const c of chapters) assert.ok(c.film.frames.length && c.steps.length, c.title);
  for (const sundial of [true, false]) {
    const s = guide.guide({ sundial });
    assert.equal(new Set(s.map((x) => x.id)).size, s.length);
    const all = JSON.stringify(s.filter((x) => x.id !== 'together').map((x) => x.blocks.filter((b) => b.is !== 'film')));
    for (const fn of ['abs', 'and', 'avg', 'exp', 'if', 'ln', 'log', 'max', 'min', 'not', 'or', 'pow', 'round', 'sqrt', 'sum']) assert.ok(all.includes(`\`${fn}`), fn);
  }
});
