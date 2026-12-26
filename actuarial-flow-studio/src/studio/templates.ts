/** Starter flowcharts. Written as short lists and laid out when one is chosen. */
import { autoLayout, type LayoutKind } from './layout';
import { addNode, connect, makeNode, newFlow } from './ops';
import type { Flow, FlowEdge, FlowGroup, FlowNode, ID, NodeType, PaletteKey, Port, Variable } from './types';
import { uid } from './types';

export interface Template {
  id: string;
  name: string;
  about: string;
  make: () => Flow;
}

type Step = [key: string, type: NodeType, title: string, patch?: Partial<Omit<FlowNode, 'items'>> & { in?: string; ins?: string[]; outs?: string[]; items?: string[]; reads?: string[]; makes?: string[] }];
/** "a.out > b.in": the port names are optional. */
type Arrow = [from: string, to: string, label?: string, patch?: Partial<FlowEdge>];

function build(name: string, about: string, layout: LayoutKind, groups: Record<string, [title: string, palette: PaletteKey, kind: FlowGroup['kind']]>, vars: (Partial<Variable> & { key: string })[], steps: Step[], arrows: Arrow[]): Flow {
  let f = newFlow(name);
  f.meta.description = about;
  const varId = new Map<string, ID>();
  for (const v of vars) {
    const id = uid('v');
    varId.set(v.key, id);
    f.variables[id] = { id, label: '', category: '', type: 'number', value: '', unit: '', formula: '', sourceId: null, ...v };
  }
  const groupId = new Map<string, ID>();
  for (const [key, [title, palette, kind]] of Object.entries(groups)) {
    const id = uid('g');
    groupId.set(key, id);
    f.groups[id] = { id, kind, title, description: '', x: 0, y: 0, w: 320, h: 200, parentId: null, collapsed: false, look: { palette } };
  }
  const nodeId = new Map<string, ID>();
  const portId = new Map<string, ID>();
  for (const [key, type, title, p = {}] of steps) {
    const { in: inside, ins = [''], outs = [''], items = [], reads = [], makes = [], ...patch } = p;
    const n = makeNode(type, { x: 0, y: steps.findIndex((s) => s[0] === key) }, { title, ...patch, groupId: inside ? groupId.get(inside)! : null, items: items.map((text) => ({ id: uid('i'), text })), consumes: reads.map((k) => varId.get(k)!) });
    nodeId.set(key, n.id);
    const ports: Port[] = type === 'note' ? [] : [...ins.map((q): Port => ({ id: uid('p'), nodeId: n.id, dir: 'in', side: 'left', name: q })), ...outs.map((q): Port => ({ id: uid('p'), nodeId: n.id, dir: 'out', side: 'right', name: q }))];
    for (const q of ports) {
      portId.set(`${key}.${q.dir}.${q.name}`, q.id);
      if (!portId.has(`${key}.${q.dir}`)) portId.set(`${key}.${q.dir}`, q.id);
    }
    f = addNode(f, n, ports);
    for (const k of makes) f.variables[varId.get(k)!].sourceId = n.id;
  }
  for (const [from, to, label = '', patch] of arrows) {
    const [a, ap] = from.split('.');
    const [b, bp] = to.split('.');
    f = connect(f, portId.get(ap ? `${a}.out.${ap}` : `${a}.out`)!, portId.get(bp ? `${b}.in.${bp}` : `${b}.in`)!, { label, ...patch }).flow;
  }
  return autoLayout(f, layout);
}

const calc: Partial<FlowEdge> = { category: 'calculation' };

const rater = () =>
  build(
    'Pricing and reserving rater',
    'From claims and exposure data to an indicated premium. Change an assumption in Variables to see what moves.',
    'right',
    { data: ['Data', 'neutral', 'group'], reserve: ['Reserving', 'teal', 'group'], price: ['Pricing', 'blue', 'group'] },
    [
      { key: 'incurred_loss', label: 'Incurred loss to date', category: 'Data', type: 'currency', value: '4,200,000', unit: '$' },
      { key: 'earned_prem', label: 'Earned premium', category: 'Data', type: 'currency', value: '8,500,000', unit: '$' },
      { key: 'rate_change', label: 'Rate change since the experience period', category: 'Assumptions', type: 'percent', value: '6%' },
      { key: 'ldf_12_ult', label: 'Development factor, 12 months to ultimate', category: 'Assumptions', type: 'number', value: '1.35' },
      { key: 'sev_trend', label: 'Annual severity trend', category: 'Assumptions', type: 'percent', value: '5%' },
      { key: 'trend_years', label: 'Years of trend', category: 'Assumptions', type: 'number', value: '2' },
      { key: 'expense_ratio', label: 'Expense ratio', category: 'Assumptions', type: 'percent', value: '28%' },
      { key: 'target_profit', label: 'Target profit', category: 'Assumptions', type: 'percent', value: '5%' },
      { key: 'ultimate_loss', label: 'Ultimate loss', category: 'Reserving', type: 'currency', unit: '$', formula: '= incurred_loss * ldf_12_ult' },
      { key: 'ibnr', label: 'IBNR', category: 'Reserving', type: 'currency', unit: '$', formula: '= ultimate_loss - incurred_loss' },
      { key: 'onlevel_prem', label: 'On-level premium', category: 'Pricing', type: 'currency', unit: '$', formula: '= earned_prem * (1 + rate_change)' },
      { key: 'base_lr', label: 'Trended loss ratio', category: 'Pricing', type: 'percent', formula: '= ultimate_loss * (1 + sev_trend) ^ trend_years / onlevel_prem' },
      { key: 'indicated_change', label: 'Indicated rate change', category: 'Pricing', type: 'percent', formula: '= base_lr / (1 - expense_ratio - target_profit) - 1' },
    ],
    [
      ['claims', 'data', 'Claims extract', { in: 'data', subtitle: 'Incurred loss by accident year at 12 months', ins: [], makes: ['incurred_loss'], aiInstructions: 'Load the claims extract. Reject rows without an accident year. Reconcile the total to the ledger within 0.1%.' }],
      ['expo', 'data', 'Premium and exposure', { in: 'data', subtitle: 'Earned premium with the rate history', ins: [], makes: ['earned_prem', 'rate_change'] }],
      ['recon', 'decision', 'Agrees with the ledger?', { in: 'data', ins: ['claims', 'premium'], outs: ['yes', 'no'] }],
      ['fix', 'process', 'Correct the extract', { in: 'data', status: 'draft' }],
      ['ldf', 'calculation', 'Select development factors', { in: 'reserve', subtitle: 'Volume-weighted, all years', items: ['Paid and incurred triangles', 'Tail factor', 'Peer review'], makes: ['ldf_12_ult'], status: 'review' }],
      ['ult', 'calculation', 'Ultimate loss', { in: 'reserve', formula: 'ultimate_loss = incurred_loss * ldf_12_ult', ins: ['claims', 'factors'], outs: ['ultimate', 'IBNR'], makes: ['ultimate_loss', 'ibnr'] }],
      ['trend', 'data', 'Trend assumptions', { in: 'price', ins: [], makes: ['sev_trend', 'trend_years'] }],
      ['onlevel', 'calculation', 'On-level premium', { in: 'price', formula: 'onlevel_prem = earned_prem * (1 + rate_change)', makes: ['onlevel_prem'] }],
      ['lr', 'calculation', 'Trended loss ratio', { in: 'price', ins: ['loss', 'premium', 'trend'], formula: 'base_lr = ultimate_loss * (1 + sev_trend) ^ trend_years / onlevel_prem', makes: ['base_lr'] }],
      ['ind', 'calculation', 'Indicated rate change', { in: 'price', formula: 'indicated_change = base_lr / (1 - expense_ratio - target_profit) - 1', makes: ['indicated_change'], status: 'in_progress' }],
      ['book', 'output', 'IBNR for the quarter', { outs: [], reads: ['ibnr'], status: 'draft' }],
      ['memo', 'output', 'Rate indication memo', { outs: [], reads: ['indicated_change'], items: ['Method and assumptions', 'Sensitivity to trend', 'Sign-off'], status: 'draft' }],
    ],
    [
      ['claims', 'recon.claims'], ['expo', 'recon.premium'], ['recon.no', 'fix', 'No'], ['fix', 'recon.claims', 'Reload', { line: 'dashed' }],
      ['recon.yes', 'ldf', 'Yes'], ['recon.yes', 'ult.claims'], ['ldf', 'ult.factors', '', calc], ['expo', 'onlevel', '', calc],
      ['ult.ultimate', 'lr.loss', '', calc], ['onlevel', 'lr.premium', '', calc], ['trend', 'lr.trend', '', calc], ['lr', 'ind', '', calc], ['ult.IBNR', 'book'], ['ind', 'memo'],
    ],
  );

const webApp = () =>
  build(
    'Web app architecture',
    'Screens, the services behind them, and where the data lives.',
    'right',
    { screens: ['Screens', 'violet', 'frame'], services: ['Services', 'blue', 'frame'], store: ['Data', 'neutral', 'frame'] },
    [],
    [
      ['signin', 'screen', 'Sign in', { in: 'screens', items: ['Email and password', 'Forgotten password'] }],
      ['home', 'screen', 'Dashboard', { in: 'screens', items: ['Overview', 'Recent activity', 'Search'], outs: ['open', 'load'], aiInstructions: 'Show a skeleton while loading. Keep the last result on screen if a refresh fails.' }],
      ['detail', 'screen', 'Record', { in: 'screens', items: ['Details', 'History', 'Files'], outs: ['save', 'upload'] }],
      ['auth', 'process', 'Auth service', { in: 'services', subtitle: 'Issues and checks sessions' }],
      ['api', 'process', 'Records API', { in: 'services', ins: ['read', 'write'], outs: ['query', 'event'], items: ['GET /records', 'GET /records/:id', 'PUT /records/:id'] }],
      ['files', 'process', 'File service', { in: 'services', subtitle: 'Checks type and size, then stores' }],
      ['worker', 'process', 'Background jobs', { in: 'services', subtitle: 'Email and search index' }],
      ['db', 'data', 'Database', { in: 'store', outs: [], subtitle: 'Users, records, audit log' }],
      ['blob', 'data', 'File storage', { in: 'store', outs: [] }],
      ['search', 'data', 'Search index', { in: 'store', outs: [] }],
    ],
    [
      ['signin', 'home', 'Signed in', { category: 'navigation' }], ['home.open', 'detail', 'Open', { category: 'navigation' }], ['signin', 'auth', 'POST /session', { category: 'api' }],
      ['home.load', 'api.read', 'GET', { category: 'api' }], ['detail.save', 'api.write', 'PUT', { category: 'api' }], ['detail.upload', 'files', 'Upload', { category: 'api' }],
      ['auth', 'db'], ['api.query', 'db', 'SQL'], ['api.event', 'worker', 'Changed', { line: 'dashed' }], ['files', 'blob'], ['worker', 'search'],
    ],
  );

const approval = () =>
  build(
    'Task and approval',
    'A request that is done, checked and approved, with the way back when changes are needed.',
    'lanes',
    { ask: ['Requester', 'blue', 'swimlane'], team: ['Team', 'teal', 'swimlane'], lead: ['Approver', 'amber', 'swimlane'] },
    [],
    [
      ['start', 'process', 'Send the request', { in: 'ask', ins: [], items: ['What is needed', 'By when'] }],
      ['work', 'process', 'Do the work', { in: 'team' }],
      ['check', 'process', 'Check it', { in: 'team', items: ['Complete', 'Numbers agree', 'Saved in the right place'] }],
      ['ok', 'decision', 'Approved?', { in: 'lead', outs: ['yes', 'no'] }],
      ['done', 'output', 'Receive the result', { in: 'ask', outs: [] }],
    ],
    [['start', 'work'], ['work', 'check'], ['check', 'ok'], ['ok.yes', 'done', 'Yes'], ['ok.no', 'work', 'Changes needed', { line: 'dashed' }]],
  );

export const TEMPLATES: Template[] = [
  { id: 'blank', name: 'Blank canvas', about: 'Start with nothing', make: () => newFlow('Untitled flowchart') },
  { id: 'rater', name: 'Pricing and reserving rater', about: 'Data, reserving and pricing with live variables', make: rater },
  { id: 'webapp', name: 'Web app architecture', about: 'Screens, services and data', make: webApp },
  { id: 'approval', name: 'Task and approval', about: 'Three lanes with a way back', make: approval },
];
