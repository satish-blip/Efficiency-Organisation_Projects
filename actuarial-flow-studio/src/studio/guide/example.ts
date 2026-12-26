/**
 * The small flowchart the guide builds, and the films that show how. Every picture is made by running the
 * editor's own operations, so the guide shows what the editor really does.
 */
import { autoLayout } from '../layout';
import { boxOf, portPoint, union } from '../measure';
import { addComment, addNode, addPort, assign, connect, group, makeNode, newFlow, patchEdges, patchGroup, patchNodes, reparent, setCategory, setLook } from '../ops';
import { portsOf } from '../graph';
import type { Box, Dir, Flow, FlowEdge, ID, NodeType, Pt, Variable } from '../types';
import { uid, values } from '../types';
import { autoWire, evaluateAll, formatValue, lineage, runSandbox, varsMadeBy } from '../variables';

/** A panel drawn beside the canvas: what to look for in the real one, and what to type in it. */
export interface Panel {
  title: string;
  /** `on` marks the row being filled in. */
  rows: { label: string; value: string; on?: boolean }[];
}

export interface Frame {
  flow: Flow;
  /** One sentence under the picture. */
  say: string;
  ms?: number;
  /** Where the pointer is, in the flowchart. */
  at?: Pt;
  down?: boolean;
  selected?: ID[];
  /** Rings in a colour of their own. */
  marks?: Map<ID, string>;
  /** Only these stand out. */
  lit?: Set<ID>;
  /** Values shown on the steps while What if is on. */
  live?: Map<ID, string>;
  /** What the picture is zoomed to; everything when left out. */
  near?: ID[];
  /** …or to this part of the canvas. */
  room?: Box;
  /** An arrow being pulled. */
  pull?: [Pt, Pt];
  box?: Box;
  panel?: Panel;
}
export interface Film {
  name: string;
  frames: Frame[];
}

export const ADDED = '#059669';
export const CHANGED = '#d97706';
export const UP = '#7c3aed';
export const DOWN = '#0d9488';

const ASHA = { id: 'guide-asha', name: 'Asha Rao', role: 'Pricing actuary' };

type Key = 'data' | 'ratio' | 'target' | 'review' | 'price' | 'screen' | 'letter' | 'note';
/** Where each step is first put: untidy on purpose. */
const STEPS: [Key, NodeType, string, number, number][] = [
  ['data', 'data', 'Claims and premium', 0, 64],
  ['ratio', 'calculation', 'Loss ratio', 272, 0],
  ['target', 'decision', 'Above target?', 528, 80],
  ['review', 'subflow', 'Rate review', 816, 0],
  ['price', 'process', 'Agree the price', 784, 224],
  ['screen', 'screen', 'Quote screen', 512, 320],
  ['letter', 'output', 'Renewal letter', 240, 304],
  ['note', 'note', 'Target set in January', 0, 288],
];
const VARS: (Partial<Variable> & { key: string })[] = [
  { key: 'claims_paid', label: 'Claims paid', category: 'Data', type: 'currency', value: '620,000', unit: '$' },
  { key: 'premium', label: 'Premium', category: 'Data', type: 'currency', value: '1,000,000', unit: '$' },
  { key: 'target_ratio', label: 'Target loss ratio', category: 'Assumptions', type: 'percent', value: '60%' },
  { key: 'loss_ratio', label: 'Loss ratio', category: 'Results', type: 'percent', formula: '= claims_paid / premium' },
  { key: 'rate_change', label: 'Rate change needed', category: 'Results', type: 'percent', formula: '= max(0, loss_ratio / target_ratio - 1)' },
];

export interface Chapter {
  id: string;
  title: string;
  /** What to do, one line each. */
  steps: string[];
  film: Film;
}

interface Lesson {
  chapters: Chapter[];
  films: Record<'quick' | 'fold' | 'trace' | 'wire', Film>;
  /** The finished flowchart. */
  done: Flow;
  /** The parts by name, for the still pictures. */
  id: Record<Key, ID>;
}

const port = (f: Flow, node: ID, dir: Dir, name?: string) => portsOf(f, node).find((p) => p.dir === dir && (name === undefined || p.name === name))!;
const middle = (f: Flow, id: ID): Pt => {
  const b = boxOf(f, id)!;
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};

export function makeLesson(): Lesson {
  let f = newFlow('Renewal price check');
  f.meta.description = 'Is this renewal priced high enough? The example from How to use: it has every kind of step, and uses every part of the editor.';
  const id = Object.fromEntries(STEPS.map(([k]) => [k, uid('n')])) as Record<Key, ID>;
  const chapters: Chapter[] = [];
  let frames: Frame[] = [];
  const show = (say: string, more: Omit<Frame, 'flow' | 'say'> = {}) => frames.push({ flow: f, say, ...more });
  const chapter = (key: string, title: string, steps: string[]) => {
    chapters.push({ id: key, title, steps, film: { name: title, frames } });
    frames = [];
  };

  /* 1. the eight kinds of step */
  const all = f;
  const placed = STEPS.reduce((x, [k, type, title, px, py]) => addNode(x, makeNode(type, { x: px, y: py }, { id: id[k], title, w: 176 })), all);
  const only = (n: number): Flow => ({ ...placed, nodes: Object.fromEntries(STEPS.slice(0, n).map(([k]) => [id[k], placed.nodes[id[k]]])) });
  const WHY: Record<Key, string> = {
    data: 'Data: where the numbers come from.',
    ratio: 'Calculation: a formula or a model.',
    target: 'Decision: a question with branches.',
    review: 'Subflow: stands for another flowchart.',
    price: 'Step: work that somebody does.',
    screen: 'Screen: a page that people see.',
    letter: 'Output: the result.',
    note: 'Note: a remark on the canvas. It has no dots, so no arrows.',
  };
  // The whole canvas is in view from the start, so the picture does not jump.
  const wide = STEPS.map(([k]) => id[k]);
  const room = union(wide.map((n) => boxOf(placed, n)!))!;
  STEPS.forEach(([k], i) => {
    f = only(i + 1);
    const c = middle(placed, id[k]);
    show(WHY[k], { at: { x: c.x + 40, y: c.y + 20 }, selected: [id[k]], room, ms: 1700 });
  });
  chapter('steps', 'Put down the steps', [
    'Press **New**, then type `Renewal price check` in the name box at the top.',
    'In the bar at the left, click each kind of step once, or drag it onto the canvas. You can also double-click the canvas and type a name.',
    'Double-click a step to name it. Use the eight names in the picture.',
  ]);

  /* 2. arrows */
  f = { ...placed };
  const outs = ['yes', 'no'];
  f = { ...f, ports: { ...f.ports, [port(f, id.target, 'out').id]: { ...port(f, id.target, 'out'), name: outs[0] } } };
  f = addPort(f, id.target, 'out', outs[1]).flow;
  show('A decision gets one output for each answer. Name them under Ports.', { selected: [id.target], near: [id.target, id.review], panel: { title: 'Decision', rows: [{ label: 'Outputs', value: 'yes', on: true }, { label: '', value: 'no', on: true }] }, ms: 3000 });
  const edges: Record<string, ID> = {};
  const LINKS: [string, Key, Key, string?][] = [['a', 'data', 'ratio'], ['b', 'ratio', 'target'], ['c', 'target', 'review', 'yes'], ['d', 'target', 'price', 'no'], ['e', 'review', 'price'], ['g', 'price', 'screen'], ['h', 'screen', 'letter']];
  LINKS.forEach(([k, a, b, name], i) => {
    const [from, to] = [port(f, id[a], 'out', name), port(f, id[b], 'in')];
    const [p, q] = [portPoint(f, from), portPoint(f, to)];
    if (i < 3) {
      show(i ? 'Do the same for the next one.' : 'Press on the dot at the right of a step…', { at: p, down: true, near: wide, ms: 900 });
      show(i ? 'Let go anywhere on the step.' : '…and pull it to the step that comes next.', { at: q, down: true, pull: [p, q], near: wide, ms: 1300 });
    }
    const r = connect(f, from.id, to.id);
    f = r.flow;
    edges[k] = r.id;
    if (i >= 3) show(i === 3 ? 'One output can lead to several steps, and several arrows can meet in one.' : 'Carry on until every step is joined.', { at: q, near: wide, ms: 900 });
  });
  show('The arrows know what they join: branches are amber, calculations green.', { near: wide, ms: 2600 });
  chapter('arrows', 'Join them with arrows', [
    'Click **Above target?**. Under **Ports**, name its output `yes`, press **Add output** and name that one `no`.',
    'Press on the dot at the right of a step and pull it to the next step.',
    'Join them in this order: Claims and premium, Loss ratio, Above target?. From `yes` to Rate review, from `no` to Agree the price. Then Rate review, Agree the price, Quote screen, Renewal letter.',
  ]);

  /* 3. variables */
  const varId = Object.fromEntries(VARS.map((v) => [v.key, uid('v')]));
  const withVars = (n: number, base: Flow): Flow => ({ ...base, variables: Object.fromEntries(VARS.slice(0, n).map((v) => [varId[v.key], { id: varId[v.key], label: '', category: '', type: 'number', value: '', unit: '', formula: '', sourceId: null, ...v } as Variable])) });
  const table = (n: number, on: number): Panel => ({ title: 'Variables', rows: VARS.slice(0, n).map((v, i) => ({ label: v.key, value: v.value ?? v.formula ?? '', on: i === on })) });
  const base = f;
  VARS.slice(0, 3).forEach((_, i) => {
    f = withVars(i + 1, base);
    show(['Press Variables, then Add. Give it a key and a value.', 'One row for each number that your steps share.', 'An assumption is a variable too. In a % variable, 60 and 60% are the same.'][i], { near: wide, panel: table(i + 1, i), ms: 2400 });
  });
  f = withVars(5, base);
  show('A variable can have a formula in place of a value. It is worked out for you.', { near: wide, panel: { title: 'Result', rows: [...evaluateAll(f)].slice(3).map(([k, r]) => ({ label: f.variables[k].key, value: r.ok ? formatValue(f.variables[k], r.n) : '', on: true })) }, ms: 3400 });
  chapter('variables', 'List the numbers', [
    'Press **Variables** at the top. Press **Add** for each row, and fill in the key, type and value.',
    '`claims_paid` 620,000 and `premium` 1,000,000 are Currency. `target_ratio` 60% is a %.',
    'Add two % variables with a formula in place of a value: `loss_ratio` is `= claims_paid / premium`, and `rate_change` is `= max(0, loss_ratio / target_ratio - 1)`.',
    'The **Result** column shows 62% and 3.333%.',
  ]);

  /* 4. variables on steps */
  const makes = (keys: string[], node: ID) => { f = { ...f, variables: { ...f.variables, ...Object.fromEntries(keys.map((k) => [varId[k], { ...f.variables[varId[k]], sourceId: node }])) } }; };
  makes(['claims_paid', 'premium'], id.data);
  show('Makes: the variables that come out of this step.', { selected: [id.data], near: [id.data, id.ratio], panel: { title: 'Data', rows: [{ label: 'Makes', value: 'claims_paid, premium', on: true }] }, ms: 2600 });
  f = patchNodes(f, [id.ratio], { formula: 'loss_ratio = claims_paid / premium' });
  makes(['loss_ratio'], id.ratio);
  show('Name a variable in the formula, and it counts as used here.', { selected: [id.ratio], near: [id.data, id.ratio], panel: { title: 'Calculation', rows: [{ label: 'Formula', value: 'loss_ratio = claims_paid / premium', on: true }, { label: 'Uses', value: 'claims_paid, premium' }, { label: 'Makes', value: 'loss_ratio', on: true }] }, ms: 3200 });
  f = patchNodes(f, [id.target], { consumes: [varId.loss_ratio, varId.target_ratio] });
  makes(['rate_change'], id.review);
  f = patchNodes(f, [id.review], { formula: 'rate_change = max(0, loss_ratio / target_ratio - 1)' });
  f = patchNodes(f, [id.price], { consumes: [varId.rate_change] });
  f = patchNodes(f, [id.note], { subtitle: 'target_ratio is agreed once a year.' });
  show('Without a formula, pick the variables under Uses.', { selected: [id.target], near: [id.ratio, id.target, id.review], panel: { title: 'Decision', rows: [{ label: 'Uses', value: 'loss_ratio, target_ratio', on: true }] }, ms: 2800 });
  chapter('bind', 'Say which step makes and uses them', [
    'Click **Claims and premium**. Under **Formula and variables**, choose `claims_paid` and `premium` at **Makes**.',
    'Click **Loss ratio** and type the formula `loss_ratio = claims_paid / premium`. The two inputs appear at **Uses** on their own. Choose `loss_ratio` at **Makes**.',
    'On **Rate review**, type `rate_change = max(0, loss_ratio / target_ratio - 1)` and choose `rate_change` at **Makes**.',
    'On **Above target?**, choose `loss_ratio` and `target_ratio` at **Uses**. On **Agree the price**, choose `rate_change`.',
    'Click the note, and type `target_ratio is agreed once a year.` in **Summary**.',
  ]);

  /* 5. one step in full */
  const near = [id.price];
  const fill = (say: string, rows: Panel['rows'], change: (x: Flow) => Flow, ms = 1900) => {
    f = change(f);
    show(say, { selected: near, near, panel: { title: 'Step', rows }, ms });
  };
  fill('Summary: a line under the name. Status: how far it is.', [{ label: 'Summary', value: 'With the broker', on: true }, { label: 'Status', value: 'In progress', on: true }], (x) => patchNodes(x, near, { subtitle: 'With the broker', status: 'in_progress' }), 2400);
  fill('People: who does it. Team: which team it sits with.', [{ label: 'People', value: 'Asha Rao', on: true }, { label: 'Team', value: 'Pricing', on: true }], (x) => patchNodes(assign(x, near, ASHA, true), near, { team: 'Pricing' }), 2400);
  fill('List: the parts of the work. Paste several lines to add them all.', [{ label: 'List', value: 'Check the rate change', on: true }, { label: '', value: 'Call the broker', on: true }], (x) => patchNodes(x, near, { items: ['Check the rate change', 'Call the broker'].map((text) => ({ id: uid('i'), text })) }), 2400);
  fill('Notes and AI instructions stay in the panel. They go into the exports.', [{ label: 'Notes', value: 'Allow two days for a reply', on: true }, { label: 'Instructions for an AI agent', value: 'Reject a price below cost', on: true }], (x) => patchNodes(x, near, { notes: 'Allow two days for a reply.', aiInstructions: 'Reject a price below cost. Record who agreed it.' }), 2800);
  fill('Colours: a palette, or your own.', [{ label: 'Colours and border', value: 'Maroon', on: true }], (x) => setLook(x, near, { palette: 'maroon' }));
  chapter('details', 'Fill in one step', [
    'Click **Agree the price**. Everything about it is in the pane at the right.',
    'Type a **Summary** and choose a **Status**.',
    'Under **People**, type a name and press Enter. Fill in **Team**.',
    'Open **List** and add two lines. Open **Notes** and **Instructions for an AI agent** and type in them.',
    'Under **Colours and border**, choose another palette.',
  ]);

  /* 6. arrows in detail */
  const label = (k: string, text: string, patch: Partial<FlowEdge> = {}) => { f = patchEdges(f, [edges[k]], { label: text, ...patch }); };
  label('c', 'Yes');
  label('d', 'No');
  show('Click an arrow to give it a label.', { selected: [edges.c, edges.d], near: [id.target, id.review, id.price], panel: { title: 'Arrow', rows: [{ label: 'Label', value: 'Yes', on: true }, { label: 'Kind', value: 'Control / branch' }] }, ms: 2400 });
  f = setCategory(f, [edges.g], 'navigation');
  f = setCategory(f, [edges.h], 'api');
  label('h', 'Send', { animated: true });
  show('Kind sets its colour. The legend can hide a whole kind.', { selected: [edges.g, edges.h], near: [id.price, id.screen, id.letter], panel: { title: 'Arrow', rows: [{ label: 'Kind', value: 'API / handoff', on: true }, { label: 'Show movement', value: 'On', on: true }] }, ms: 2800 });
  const back = connect(f, port(f, id.letter, 'out').id, port(f, id.data, 'in').id, { label: 'Next year' });
  f = setCategory(back.flow, [back.id], 'reference');
  edges.i = back.id;
  show('A Reference is only a link to look at. It does not count as a loop.', { selected: [edges.i], near: [id.letter, id.data, id.note], panel: { title: 'Arrow', rows: [{ label: 'Label', value: 'Next year' }, { label: 'Kind', value: 'Reference', on: true }] }, ms: 2800 });
  chapter('kinds', 'Label and style the arrows', [
    'Click the arrow from `yes` and type the **Label** `Yes`. Give the other one `No`.',
    'Click the arrow to Quote screen, and set **Kind** to Screen navigation. Set the one to Renewal letter to API / handoff, with the label `Send`, and tick **Show movement along the arrow**.',
    'Pull an arrow from Renewal letter back to Claims and premium. Label it `Next year` and set **Kind** to Reference.',
  ]);

  /* 7. groups */
  const inside = (keys: Key[]): Box => {
    const b = keys.map((k) => boxOf(f, id[k])!);
    const x = Math.min(...b.map((q) => q.x)) - 24;
    const y = Math.min(...b.map((q) => q.y)) - 24;
    return { x, y, w: Math.max(...b.map((q) => q.x + q.w)) + 24 - x, h: Math.max(...b.map((q) => q.y + q.h)) + 24 - y };
  };
  const b1 = inside(['data', 'ratio']);
  show('Hold Shift and drag a box around some steps.', { at: { x: b1.x + b1.w, y: b1.y + b1.h }, down: true, box: b1, selected: [id.data, id.ratio], near: wide, ms: 1900 });
  const groupOf = (keys: Key[], title: string, kind: 'group' | 'frame' | 'swimlane', palette: 'teal' | 'amber' | 'blue') => {
    const r = group(f, keys.map((k) => id[k]), { title, kind, look: { palette } })!;
    f = r.flow;
    return r.id;
  };
  const g1 = groupOf(['data', 'ratio'], 'Work it out', 'group', 'teal');
  show('Press Ctrl/⌘ G, and name the group.', { selected: [g1], near: wide, panel: { title: 'Group', rows: [{ label: 'Name', value: 'Work it out', on: true }, { label: 'Kind', value: 'Group' }] }, ms: 2400 });
  const g2 = groupOf(['target', 'review', 'price'], 'Decide', 'frame', 'amber');
  const g3 = groupOf(['screen', 'letter'], 'Tell the customer', 'swimlane', 'blue');
  show('A group can also be a frame or a swimlane. It works the same way.', { selected: [g2, g3], near: wide, ms: 2800 });
  chapter('groups', 'Group what belongs together', [
    'Hold **Shift** and drag a box around Claims and premium and Loss ratio. Press **Ctrl/⌘ G** and name the group `Work it out`.',
    'Group Above target?, Rate review and Agree the price as `Decide`, and set **Kind** to Frame.',
    'Group Quote screen and Renewal letter as `Tell the customer`, and set **Kind** to Swimlane.',
  ]);

  /* 8. tidy up */
  show('It works, but it is untidy.', { near: wide, ms: 1600 });
  f = autoLayout(f, 'right');
  show('Tidy up, Left to right: steps and groups move into place.', { ms: 2800 });
  const right = f;
  f = autoLayout(f, 'down');
  show('Top to bottom suits a tall page.', { ms: 2600 });
  f = autoLayout(right, 'lanes');
  show('A lane per group shows who hands over to whom.', { ms: 2600 });
  f = right;
  show('Ctrl/⌘ Z takes you back to the one that you liked.', { ms: 2200 });
  chapter('tidy', 'Tidy up', [
    'Press **Tidy up**, then **Left to right**.',
    'Try **Top to bottom** and **A lane per group** too. Press **Ctrl/⌘ Z** to go back.',
  ]);

  /* 9. checks */
  const good = f;
  f = patchNodes(f, [id.ratio], { formula: 'loss_ratio = claims_paid / premum_net' });
  show('A name in this formula is misspelt.', { selected: [id.ratio], near: [id.data, id.ratio], panel: { title: 'Checks 1', rows: [{ label: 'Error', value: 'uses premum_net, which is not a variable', on: true }] }, marks: new Map([[id.ratio, '#dc2626']]), ms: 3000 });
  f = good;
  show('Click a line in Checks to go to the step. Fix it there.', { selected: [id.ratio], near: [id.data, id.ratio], panel: { title: 'Checks', rows: [{ label: 'All good', value: 'No loops, broken variables or loose steps' }] }, marks: new Map([[id.ratio, ADDED]]), ms: 2600 });
  chapter('checks', 'See what the checks say', [
    'Press **Checks**. It lists loops, names that match no variable, and steps that nothing leads to.',
    'Try it: misspell `premium` in the formula of Loss ratio as `premum_net`. The button now shows a count. Press **Ctrl/⌘ Z** to put it right.',
  ]);

  /* 10. what if */
  const live = (over: Record<ID, string>) => {
    const s = runSandbox(f, over);
    const text = new Map(values(f.nodes).map((n) => [n.id, varsMadeBy(f, n).map((v) => { const x = s.now.get(v.id)!; return x.ok ? `${v.key} = ${formatValue(v, x.n)}` : v.key; }).join(', ')]).filter(([, t]) => t) as [ID, string][]);
    const res = (key: string) => { const v = f.variables[varId[key]]; const x = s.now.get(v.id)!; return x.ok ? formatValue(v, x.n) : ''; };
    return { live: text, marks: new Map([...s.nodes].map((n) => [n, CHANGED])), res };
  };
  const calm = live({});
  show('Press Variables, then What if. The steps show their values.', { near: [id.data, id.ratio, id.target, id.review, id.price], live: calm.live, panel: { title: 'What if', rows: [{ label: 'claims_paid', value: '$620,000' }, { label: 'loss_ratio', value: calm.res('loss_ratio') }, { label: 'rate_change', value: calm.res('rate_change') }] }, ms: 2800 });
  const hot = live({ [varId.claims_paid]: '750,000' });
  show('Try 750,000 claims. What moves is ringed, and nothing is saved.', { near: [id.data, id.ratio, id.target, id.review, id.price], live: hot.live, marks: hot.marks, panel: { title: 'What if', rows: [{ label: 'claims_paid', value: '750,000', on: true }, { label: 'loss_ratio', value: hot.res('loss_ratio') }, { label: 'rate_change', value: hot.res('rate_change') }] }, ms: 3600 });
  chapter('whatif', 'Try other numbers', [
    'Press **Variables**, then **What if**. A new column appears.',
    'Type `750000` beside `claims_paid`. The loss ratio becomes 75%, and the rate change 25%.',
    'Press **What if** again to stop. Your flowchart has not changed.',
  ]);

  /* 11. versions */
  const { snapshots: _s, app: _a, schemaVersion: _v, ...content } = f;
  const v1 = { id: uid('s'), name: 'First draft', at: f.meta.createdAt, content };
  f = { ...f, snapshots: [v1] };
  show('Save a version before a big change.', { panel: { title: 'Versions', rows: [{ label: 'Name of this version', value: 'First draft', on: true }] }, ms: 2200 });
  const before = f;
  const extra = makeNode('process', { x: 0, y: 0 }, { title: 'Peer review', w: 176 });
  f = addNode(f, extra);
  f = connect(f, port(f, id.price, 'out').id, port(f, extra.id, 'in').id).flow;
  f = reparent({ ...f, nodes: { ...f.nodes, [extra.id]: { ...f.nodes[extra.id], groupId: g2 } } }, []);
  f = autoLayout(patchNodes(f, [id.review], { status: 'review' }), 'right');
  show('Compare with now: green was added, amber was changed.', { near: [id.target, id.review, id.price, extra.id], marks: new Map([[extra.id, ADDED], [id.review, CHANGED]]), panel: { title: 'Versions', rows: [{ label: 'First draft', value: 'Compare with now', on: true }, { label: 'Changes', value: '1 step added, 1 changed' }] }, ms: 3400 });
  f = before;
  show('Go back to a version whenever you want. That can be undone too.', { panel: { title: 'Versions', rows: [{ label: 'First draft', value: 'Go back', on: true }] }, ms: 2400 });
  chapter('versions', 'Keep a version', [
    'Press **Versions**, type `First draft` and press **Save this version**.',
    'Add a step or change one. Press **Compare with now** to see the difference.',
    'Press the round arrow beside the version to go back to it.',
  ]);

  /* 12. present */
  show('Present hides the tools. Click a step to read all of it.', { selected: [id.price], near: [id.review, id.price], panel: { title: 'Agree the price', rows: [{ label: 'With', value: 'Asha Rao · Pricing' }, { label: 'Uses', value: 'rate_change' }, { label: 'Notes', value: 'Allow two days for a reply.' }] }, ms: 3000 });
  f = addComment(f, id.price, ASHA.name, 'Can we do this in one day?');
  show('Write a comment. The step then shows how many are open.', { selected: [id.price], near: [id.review, id.price], panel: { title: 'Comments', rows: [{ label: 'Asha Rao', value: 'Can we do this in one day?', on: true }] }, ms: 3000 });
  chapter('present', 'Present it, and comment', [
    'Press **Present**. Drag to look around, and click a step to read it.',
    'Write a comment under it. Tick the comment when it is settled.',
    'Press **Esc** to stop presenting.',
  ]);

  /* 13. export */
  const done = f;
  const FILES: [string, string][] = [['Flowchart file (JSON)', 'Opens in Flow Studio and in Sundial'], ['For an AI coding agent', 'Steps, formulas and instructions'], ['Excel', 'Shapes you can edit, and the lists'], ['Picture (PNG) or drawing (SVG)', 'For slides and documents']];
  FILES.forEach((_, i) => show(['The flowchart file holds everything, and opens in both apps.', 'The AI agent file turns the flowchart into a specification.', 'Excel has shapes that you can edit, and the lists.', 'A picture for slides, a drawing that stays sharp at any size.'][i], { panel: { title: 'Export', rows: FILES.map(([a, b], j) => ({ label: a, value: b, on: i === j })) }, ms: 2200 }));
  chapter('export', 'Take it with you', [
    'Press **Export** and choose what you need.',
    'To open a **Flowchart file** again, press **Import** in the list of flowcharts, or drop the file on that page.',
  ]);

  return { chapters, films: extras(done, id, { decide: g2 }), done, id };
}

/** Short films for things the walkthrough does not show. */
function extras(done: Flow, id: Record<Key, ID>, g: { decide: ID }): Lesson['films'] {
  /* pulling an arrow into empty space */
  let f = newFlow('Quick');
  const a = makeNode('process', { x: 0, y: 64 }, { title: 'Collect data', w: 176 });
  const quick: Frame[] = [];
  const b = makeNode('process', { x: 288, y: 64 }, { title: 'Check it', w: 176 });
  const whole = addNode(addNode(f, a), b);
  const empty = { x: 88, y: 96 };
  const room = union([a.id, b.id].map((n) => boxOf(whole, n)!))!;
  quick.push({ flow: { ...whole, nodes: {} }, say: 'Double-click where the step should go.', at: empty, down: true, room, ms: 1500 });
  f = { ...whole, nodes: { [a.id]: a } };
  quick.push({ flow: f, say: 'Type its name and press Enter.', at: { x: 120, y: 120 }, selected: [a.id], room, ms: 1800 });
  const [p, q] = [portPoint(f, port(f, a.id, 'out')), portPoint(whole, port(whole, b.id, 'in'))];
  quick.push({ flow: f, say: 'Press on its dot…', at: p, down: true, room, ms: 1100 });
  quick.push({ flow: f, say: '…pull into empty space, and let go.', at: q, down: true, pull: [p, q], room, ms: 1600 });
  f = connect(whole, port(whole, a.id, 'out').id, port(whole, b.id, 'in').id).flow;
  quick.push({ flow: f, say: 'The next step is there, already joined. Type its name.', at: { x: q.x + 60, y: q.y + 24 }, selected: [b.id], room, ms: 2400 });

  /* folding a group */
  const fold: Frame[] = [];
  const box = boxOf(done, g.decide)!;
  const arrow = { x: box.x + 17, y: box.y + 17 };
  fold.push({ flow: done, say: 'The small arrow on a group folds it.', at: arrow, ms: 1800 });
  const folded = patchGroup(done, g.decide, { collapsed: true });
  fold.push({ flow: folded, say: 'It becomes one card, and its arrows now lead to the card.', at: arrow, near: Object.keys(done.nodes), ms: 2600 });
  fold.push({ flow: autoLayout(folded, 'right'), say: 'Tidy up closes the gap. Click the arrow again to open the group.', ms: 2600 });

  /* tracing */
  const claims = values(done.variables).find((v) => v.key === 'claims_paid')!;
  const change = values(done.variables).find((v) => v.key === 'rate_change')!;
  const traced = (v: Variable) => {
    const l = lineage(done, { kind: 'variable', id: v.id });
    return { lit: new Set([...l.nodes, ...l.edges]), marks: new Map([...[...l.up].map((n) => [n, UP] as const), ...[...l.down].map((n) => [n, DOWN] as const)]) };
  };
  const trace: Frame[] = [
    { flow: done, say: 'Which steps depend on claims_paid?', ms: 1800 },
    { flow: done, say: 'Press Trace beside it: violet feeds it, green depends on it.', ...traced(claims), panel: { title: 'Trace', rows: [{ label: 'Variable', value: 'claims_paid', on: true }] }, ms: 3200 },
    { flow: done, say: 'The same for rate_change. Esc shows everything again.', ...traced(change), panel: { title: 'Trace', rows: [{ label: 'Variable', value: 'rate_change', on: true }] }, ms: 3200 },
  ];

  /* auto-wire */
  const three = ['data', 'ratio', 'target'] as const;
  const keep = new Set<ID>(three.map((k) => id[k]));
  const part: Flow = {
    ...done, groups: {}, edges: {},
    nodes: Object.fromEntries(three.map((k, i) => [id[k], { ...done.nodes[id[k]], groupId: null, x: i * 280, y: i === 1 ? 0 : 32 }])),
    ports: Object.fromEntries(values(done.ports).filter((x) => keep.has(x.nodeId)).map((x) => [x.id, x])),
    variables: Object.fromEntries(values(done.variables).map((v) => [v.id, v.sourceId && !keep.has(v.sourceId) ? { ...v, sourceId: null } : v])),
  };
  const wire: Frame[] = [
    { flow: part, say: 'These steps share variables, but no arrow says so.', ms: 2200 },
    { flow: autoWire(part).flow, say: 'Auto-wire draws a dashed arrow from the step that makes a variable to each step that uses it.', ms: 3400 },
  ];
  return { quick: { name: 'Add a step and pull the next one out of it', frames: quick }, fold: { name: 'Fold a group', frames: fold }, trace: { name: 'Trace a variable', frames: trace }, wire: { name: 'Auto-wire', frames: wire } };
}

let made: Lesson | null = null;
/** Made once, the first time somebody opens the guide. */
export const lesson = (): Lesson => (made ??= makeLesson());

/** The finished flowchart as a new one of the person's own. */
export function exampleFlow(): Flow {
  const f = makeLesson().done;
  // Asha is only somebody in the guide: she stays as a name on the step, not as one of your people.
  return { ...f, meta: { ...f.meta, id: uid('flow') } };
}
