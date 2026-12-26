/** The guide's still pictures. Each is drawn from the editor's own parts, in the colours of the app around it. */
import type { ReactNode } from 'react';
import { CardArt, EdgeArt, FrameArt, NodeArt, PortDots } from '../Art';
import { portsOf } from '../graph';
import { CATEGORY_META, DASH, NODE_META, PALETTES, STATUS_META, mix } from '../looks';
import { CARD, nodeLayout, portPoint } from '../measure';
import { addNode, addPort, connect, makeNode, newFlow } from '../ops';
import { scene } from '../scene';
import { textWidth } from '../text';
import { CATEGORIES, NODE_TYPES, PALETTE_KEYS, ROUTINGS, STATUSES, type Flow, type FlowGroup, type FlowNode, type NodeType } from '../types';
import { lesson } from './example';
import type { Ink } from './Film';

function Svg({ w, h, name, children }: { w: number; h: number; name: string; children: ReactNode }) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={name}><title>{name}</title>{children}</svg>;
}
const say = (s: Ink, size = 13, weight = 400, muted = false) => ({ fill: muted ? s.muted : s.text, fontSize: size, fontWeight: weight, fontFamily: s.font });

function Step({ flow, n, s, x = n.x, y = n.y, k = 1 }: { flow: Flow; n: FlowNode; s: Ink; x?: number; y?: number; k?: number }) {
  const ports = portsOf(flow, n.id);
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <NodeArt n={n} l={nodeLayout(flow, n)} ports={ports} people={flow.people} s={s} />
      <PortDots n={n} ports={ports} at={ports.map((p) => portPoint(flow, p))} s={s} />
    </g>
  );
}

function Dot({ x, y, n, s }: { x: number; y: number; n: number; s: Ink }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={12} style={{ fill: s.primary, stroke: s.card, strokeWidth: 2 }} />
      <text y={4.5} textAnchor="middle" style={{ fill: s.card, fontSize: 12.5, fontWeight: 700, fontFamily: s.font }}>{n}</text>
    </g>
  );
}

/** The editor, with a number on each part. The names are in the list under it. */
export function ScreenMap({ s }: { s: Ink }) {
  const bar = (x: number, y: number, w: number, h = 9, o = 0.35) => <rect x={x} y={y} width={w} height={h} rx={h / 2} style={{ fill: s.muted, opacity: o }} />;
  const { done } = lesson();
  const sc = scene(done);
  const k = 0.33;
  return (
    <Svg w={860} h={470} name="The parts of the editor">
      <rect x={0.5} y={0.5} width={859} height={469} rx={12} style={{ fill: s.background, stroke: s.border }} />
      <path d="M0.5 46V12Q0.5 0.5 12 0.5H848Q859.5 0.5 859.5 12V46Z" style={{ fill: s.card, stroke: s.border }} />
      <text x={44} y={28} style={say(s, 13.5, 600)}>Renewal price check</text>
      <path d="M26 18L19 24L26 30" style={{ fill: 'none', stroke: s.text, strokeWidth: 1.8 }} />
      {bar(216, 19, 40)}{bar(268, 19, 52)}
      {['Variables', 'Checks', 'Versions'].map((t, i) => <text key={t} x={[420, 490, 544][i]} y={28} style={say(s, 12.5)}>{t}</text>)}
      <text x={626} y={28} style={say(s, 12.5)}>Find</text>
      <text x={676} y={28} style={say(s, 12.5)}>Present</text>
      <rect x={746} y={10} width={72} height={26} rx={7} style={{ fill: s.primary }} />
      <text x={782} y={28} textAnchor="middle" style={{ ...say(s, 12.5, 600), fill: s.card }}>Export</text>
      <rect x={0.5} y={46} width={76} height={292} style={{ fill: s.card, stroke: s.border }} />
      {NODE_TYPES.map((t, i) => {
        const Icon = NODE_META[t].icon;
        return <g key={t} transform={`translate(38.5 ${56 + i * 35})`}><Icon x={-8} width={16} height={16} style={{ color: s.muted }} /><text y={27} textAnchor="middle" style={say(s, 10)}>{NODE_META[t].label}</text></g>;
      })}
      <g transform={`translate(84 110) scale(${k})`}>
        <g transform={`translate(${-Math.min(...sc.frames.map((g) => g.x))} ${-Math.min(...sc.frames.map((g) => g.y))})`}>
          {sc.frames.map((g) => <g key={g.id} transform={`translate(${g.x} ${g.y})`}><FrameArt g={g} s={s} /></g>)}
          {sc.edges.map((e) => <EdgeArt key={e.edge.id} e={e} s={s} moving={false} />)}
          {sc.nodes.map((n) => <Step key={n.id} flow={done} n={n} s={s} />)}
        </g>
      </g>
      <rect x={640} y={46} width={219.5} height={292} style={{ fill: s.card, stroke: s.border }} />
      <text x={656} y={72} style={say(s, 13, 600)}>Step</text>
      {['Name', 'Summary', 'People', 'Formula and variables', 'List'].map((t, i) => (
        <g key={t} transform={`translate(656 ${88 + i * 49})`}>
          <text y={8} style={say(s, 11, 400, true)}>{t}</text>
          <rect y={15} width={188} height={24} rx={6} style={{ fill: s.background, stroke: s.border }} />{bar(10, 23, [90, 120, 70, 140, 100][i], 8)}
        </g>
      ))}
      <rect x={516} y={272} width={112} height={56} rx={7} style={{ fill: s.card, stroke: s.border }} />
      <rect x={528} y={284} width={70} height={30} rx={3} style={{ fill: s.primary, opacity: 0.14, stroke: s.primary }} />
      <path d="M0.5 338H859.5V458Q859.5 469.5 848 469.5H12Q0.5 469.5 0.5 458Z" style={{ fill: s.card, stroke: s.border }} />
      <text x={16} y={362} style={say(s, 13, 600)}>Variables</text>
      {[['claims_paid', '620,000', '$620,000'], ['premium', '1,000,000', '$1,000,000'], ['loss_ratio', '= claims_paid / premium', '62%']].map(([a, b, c], i) => (
        <g key={a} transform={`translate(16 ${386 + i * 26})`}>
          <path d="M0 9H828" style={{ stroke: s.border }} />
          <text y={2} style={{ ...say(s, 12), fontFamily: s.mono }}>{a}</text><text x={220} y={2} style={{ ...say(s, 12), fontFamily: s.mono }}>{b}</text><text x={520} y={2} style={say(s, 12, 600)}>{c}</text>
        </g>
      ))}
      <Dot n={1} x={176} y={42} s={s} /><Dot n={2} x={76} y={66} s={s} /><Dot n={3} x={330} y={86} s={s} /><Dot n={4} x={640} y={66} s={s} /><Dot n={5} x={516} y={272} s={s} />
      <Dot n={6} x={92} y={342} s={s} /><Dot n={7} x={638} y={42} s={s} /><Dot n={8} x={696} y={42} s={s} /><Dot n={9} x={782} y={42} s={s} /><Dot n={10} x={268} y={42} s={s} />
    </Svg>
  );
}

/** One step, with a line to each part. */
export function Anatomy({ s }: { s: Ink }) {
  const { done, id } = lesson();
  const n = done.nodes[id.price];
  const l = nodeLayout(done, n);
  const k = 1.55;
  const [x, y] = [330, 28];
  const h = Math.max(360, l.h * k + 56);
  const left: [string, string, number][] = [['Input', 'Arrows arrive here', l.h / 2], ['Kind of step', 'Sets the icon and colour', 12], ['Name', 'Double-click to change it', l.titleY + 9], ['Summary', 'A line of explanation', l.subY + 8], ['List', 'The parts of the work', l.itemsY + 14], ['People and team', 'Who does it', l.footY + 14]];
  const right: [string, string, number][] = [['Status', 'How far it is', 12], ['Output', 'Pull an arrow from here', l.h / 2], ['Variables', 'What it uses and makes', l.readsY + 8], ['Open comments', 'How many are not settled', l.footY + 14]];
  // Labels are spread out evenly; the lines find their part.
  const side = (list: typeof left, at: 'left' | 'right') =>
    [...list].sort((a, b) => a[2] - b[2]).map(([name, about, py], i, all) => {
      const ly = 34 + (i * (h - 62)) / (all.length - 1);
      const px = at === 'left' ? x - 6 : x + n.w * k + 6;
      const lx = at === 'left' ? 214 : 676;
      return (
        <g key={name}>
          <path d={`M${lx} ${ly}L${px} ${y + py * k}`} style={{ stroke: s.primary, strokeWidth: 1.3, fill: 'none', opacity: 0.7 }} />
          <circle cx={px} cy={y + py * k} r={3} style={{ fill: s.primary }} />
          <text x={at === 'left' ? lx - 8 : lx + 8} y={ly - 1} textAnchor={at === 'left' ? 'end' : 'start'} style={say(s, 13.5, 600)}>{name}</text>
          <text x={at === 'left' ? lx - 8 : lx + 8} y={ly + 15} textAnchor={at === 'left' ? 'end' : 'start'} style={say(s, 12, 400, true)}>{about}</text>
        </g>
      );
    });
  return <Svg w={890} h={h} name="The parts of a step">{side(left, 'left')}{side(right, 'right')}<Step flow={done} n={n} s={s} x={x} y={y} k={k} /></Svg>;
}

const SAMPLE: Record<NodeType, Partial<FlowNode>> = {
  process: { title: 'Agree the price', subtitle: 'With the broker' },
  screen: { title: 'Quote screen', items: ['Price', 'Cover', 'Send button'].map((text) => ({ id: text, text })) },
  calculation: { title: 'Loss ratio', formula: 'loss_ratio = claims_paid / premium' },
  decision: { title: 'Above target?' },
  data: { title: 'Claims and premium', subtitle: 'Refreshed every month' },
  output: { title: 'Renewal letter', subtitle: 'PDF, sent by email' },
  note: { title: 'Remember', subtitle: 'The target is agreed once a year.' },
  subflow: { title: 'Rate review', subtitle: 'Has its own flowchart' },
};
export function StepPicture({ type, s }: { type: NodeType; s: Ink }) {
  const n = makeNode(type, { x: 8, y: 8 }, SAMPLE[type]);
  let f = addNode(newFlow(''), n);
  if (type === 'decision') {
    const out = portsOf(f, n.id).find((p) => p.dir === 'out')!;
    f = addPort({ ...f, ports: { ...f.ports, [out.id]: { ...out, name: 'yes' } } }, n.id, 'out', 'no').flow;
  }
  return <Svg w={n.w + 16} h={nodeLayout(f, n).h + 16} name={`${NODE_META[type].label}: ${n.title}`}><Step flow={f} n={n} s={s} /></Svg>;
}

export function Looks({ s }: { s: Ink }) {
  let x = 0;
  return (
    <Svg w={860} h={150} name="Statuses, palettes, borders and corners">
      <text y={14} style={say(s, 12, 600)}>Status</text>
      {STATUSES.map((k) => {
        const { label, color } = STATUS_META[k];
        const w = textWidth(label, { size: 13, weight: 500 }) + 30;
        const at = x;
        x += w + 10;
        return <g key={k} transform={`translate(${at} 24)`}><rect width={w} height={26} rx={13} style={{ fill: mix(color, 16, s.card) }} /><text x={w / 2} y={17.5} textAnchor="middle" style={{ ...say(s, 13, 500), fill: mix(color, 78, s.text) }}>{label}</text></g>;
      })}
      <text y={84} style={say(s, 12, 600)}>Palette</text>
      {PALETTE_KEYS.map((k, i) => <g key={k} transform={`translate(${8 + i * 56} 94)`}><rect width={28} height={28} rx={7} style={{ fill: PALETTES[k].accent }} /><text x={14} y={44} textAnchor="middle" style={say(s, 11, 400, true)}>{PALETTES[k].label}</text></g>)}
      <text x={490} y={84} style={say(s, 12, 600)}>Border and corners</text>
      {([['Solid', undefined, 2], ['Dashed', DASH.dashed, 8], ['Dotted', DASH.dotted, 14]] as const).map(([t, dash, r], i) => (
        <g key={t} transform={`translate(${490 + i * 122} 94)`}><rect x={1} width={104} height={28} rx={r} style={{ fill: mix(PALETTES.blue.accent, 7, s.card), stroke: PALETTES.blue.accent, strokeWidth: 1.6, strokeDasharray: dash }} /><text x={53} y={44} textAnchor="middle" style={say(s, 11, 400, true)}>{`${t}, ${['square', 'soft', 'round'][i]}`}</text></g>
      ))}
    </Svg>
  );
}

const USE: Record<(typeof CATEGORIES)[number], string> = {
  data: 'Numbers or files move on', calculation: 'A result feeds a formula', control: 'The branches of a decision', navigation: 'One screen opens another', api: 'A system or a person hands over', reference: 'Only a link to look at',
};
export function ArrowKinds({ s }: { s: Ink }) {
  return (
    <Svg w={860} h={122} name="The six kinds of arrows">
      {CATEGORIES.map((c, i) => {
        const { label, color, line } = CATEGORY_META[c];
        const ink = mix(color, 80, s.text);
        return (
          <g key={c} transform={`translate(${(i % 3) * 292} ${18 + Math.floor(i / 3) * 62})`}>
            <path d="M2 0H56" style={{ stroke: ink, strokeWidth: 2.5, strokeDasharray: DASH[line], strokeLinecap: 'round' }} />
            <path d="M64 0L53 5L55.5 0L53 -5Z" style={{ fill: ink }} />
            <text x={76} y={4} style={say(s, 13.5, 600)}>{label}</text>
            <text x={76} y={22} style={say(s, 12, 400, true)}>{USE[c]}</text>
          </g>
        );
      })}
    </Svg>
  );
}

export function Routes({ s }: { s: Ink }) {
  const NAMES = { bezier: 'Curved', orthogonal: 'Elbow', straight: 'Straight' };
  return (
    <Svg w={860} h={172} name="The three routes: curved, elbow and straight">
      {ROUTINGS.map((r, i) => {
        const a = makeNode('process', { x: 4, y: 4 }, { title: 'From', w: 92, h: 40 });
        const b = makeNode('output', { x: 170, y: 76 }, { title: 'To', w: 92, h: 40 });
        let f = addNode(addNode(newFlow(''), a), b);
        const id = (n: FlowNode, d: 'in' | 'out') => portsOf(f, n.id).find((p) => p.dir === d)!.id;
        f = connect(f, id(a, 'out'), id(b, 'in'), { routing: r }).flow;
        const sc = scene(f);
        return <g key={r} transform={`translate(${i * 296} 0)`}>{sc.edges.map((e) => <EdgeArt key={e.edge.id} e={e} s={s} />)}{sc.nodes.map((n) => <Step key={n.id} flow={f} n={n} s={s} />)}<text x={134} y={162} textAnchor="middle" style={say(s, 13, 600)}>{NAMES[r]}</text></g>;
      })}
    </Svg>
  );
}

export function GroupKinds({ s }: { s: Ink }) {
  const g = (kind: FlowGroup['kind'], title: string, palette: 'teal' | 'amber' | 'blue'): FlowGroup => ({ id: kind, kind, title, description: '', x: 0, y: 0, w: 196, h: 104, parentId: null, collapsed: false, look: { palette } });
  const list: [FlowGroup, string][] = [[g('group', 'Group', 'teal'), 'Steps that belong together'], [g('frame', 'Frame', 'amber'), 'An area, such as a system'], [g('swimlane', 'Swimlane', 'blue'), 'A person, team or phase']];
  return (
    <Svg w={890} h={140} name="Group, frame, swimlane, and a folded group">
      {list.map(([x, about], i) => <g key={x.id} transform={`translate(${2 + i * 214} 2)`}><FrameArt g={x} s={s} /><rect x={18} y={50} width={66} height={36} rx={6} style={{ fill: s.card, stroke: s.border }} /><rect x={110} y={50} width={66} height={36} rx={6} style={{ fill: s.card, stroke: s.border }} /><path d="M84 68H110" style={{ stroke: s.muted, strokeWidth: 1.5 }} /><text x={98} y={128} textAnchor="middle" style={say(s, 12, 400, true)}>{about}</text></g>)}
      <g transform="translate(646 10)"><CardArt g={{ ...g('group', 'Folded', 'teal'), collapsed: true }} count={4} s={s} /><text x={CARD.w / 2} y={120} textAnchor="middle" style={say(s, 12, 400, true)}>Any of them, folded into a card</text></g>
    </Svg>
  );
}

/** From a typed value to a step: what a variable goes through. */
export function VariableChain({ s }: { s: Ink }) {
  const card = (x: number, n: number, title: string, lines: string[], about: string) => (
    <g transform={`translate(${x} 14)`}>
      <rect x={0.5} width={190} height={104} rx={10} style={{ fill: s.card, stroke: s.border }} />
      <text x={34} y={24} style={say(s, 13, 600)}>{title}</text>
      {lines.map((t, i) => <text key={t} x={14} y={52 + i * 19} style={{ ...say(s, 12), fontFamily: s.mono }}>{t}</text>)}
      <text x={95} y={126} textAnchor="middle" style={say(s, 12, 400, true)}>{about}</text>
      <Dot n={n} x={16} y={19} s={s} />
    </g>
  );
  return (
    <Svg w={860} h={150} name="A value goes into a formula, gives a result, and shows on the steps">
      {[190, 413, 636].map((x) => <g key={x} style={{ stroke: s.primary, fill: s.primary }}><path d={`M${x + 5} 66H${x + 24}`} style={{ strokeWidth: 2 }} /><path d={`M${x + 31} 66l-9 4.5v-9z`} style={{ stroke: 'none' }} /></g>)}
      {card(0, 1, 'You type values', ['claims_paid 620,000', 'premium 1,000,000'], 'or paste them')}
      {card(223, 2, 'A formula uses them', ['= claims_paid', '  / premium'], 'by their keys')}
      {card(446, 3, 'You see the result', ['loss_ratio', '62%'], 'worked out as you type')}
      {card(669, 4, 'Steps show the link', ['uses claims_paid…', 'makes loss_ratio'], 'and arrows can follow it')}
    </Svg>
  );
}

/** One file, both apps. */
export function TwoApps({ s }: { s: Ink }) {
  const app = (x: number, name: string, lines: string[]) => (
    <g transform={`translate(${x} 8)`}>
      <rect x={0.5} width={270} height={132} rx={12} style={{ fill: s.card, stroke: s.border }} />
      <circle cx={18} cy={18} r={4} style={{ fill: s.border }} /><circle cx={32} cy={18} r={4} style={{ fill: s.border }} />
      <text x={18} y={50} style={say(s, 15, 600)}>{name}</text>
      {lines.map((t, i) => <text key={t} x={18} y={74 + i * 20} style={say(s, 12.5, 400, true)}>{t}</text>)}
    </g>
  );
  return (
    <Svg w={860} h={150} name="A flowchart file goes from Flow Studio to Sundial and back">
      {app(0, 'Flow Studio', ['On its own, in the browser', 'Type the names of people', 'Kept in this browser'])}
      {app(589, 'Sundial, Flowcharts', ['Beside your projects and tasks', 'People come from your Team', 'Part of your backups and sync'])}
      <g transform="translate(400 38)"><path d="M0 0H42L60 18V72H0Z" style={{ fill: mix(PALETTES.blue.accent, 9, s.card), stroke: s.primary, strokeWidth: 1.6 }} /><path d="M42 0V18H60" style={{ fill: 'none', stroke: s.primary, strokeWidth: 1.6 }} /><text x={30} y={46} textAnchor="middle" style={say(s, 11, 600)}>.flow.json</text></g>
      <text x={430} y={28} textAnchor="middle" style={say(s, 12.5, 600)}>Export, then Import</text>
      <g style={{ stroke: s.primary, strokeWidth: 2, fill: 'none' }}><path d="M284 62H384M376 56L385 62L376 68" /><path d="M476 62H576M568 56L577 62L568 68" /><path d="M576 92H476M484 86L475 92L484 98" /><path d="M384 92H284M292 86L283 92L292 98" /></g>
    </Svg>
  );
}
