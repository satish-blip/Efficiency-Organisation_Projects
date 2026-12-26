/** How steps, groups and arrows look. The same drawing is used on screen and in SVG and PNG exports. */
import { memo } from 'react';
import { ChevronDown, ChevronRight, MessageSquare } from 'lucide-react';
import { CATEGORY_META, colorsOf, DASH, GROUP_META, LIVE, mix, NODE_META, RADIUS_PX, STATUS_META, type Surface } from './looks';
import { CARD, F, GROUP_HEAD, HEAD_H, PAD, PORT_ROW, type NodeLayout } from './measure';
import type { EdgeShape } from './scene';
import { clip, textWidth, wrap, type Font } from './text';
import type { FlowContent, FlowGroup, FlowNode, Port } from './types';

function T({ x, y, f, fill, s, anchor, children }: { x: number; y: number; f: Font; fill: string; s: Surface; anchor?: 'middle' | 'end'; children: string }) {
  return (
    <text x={x} y={y} textAnchor={anchor} style={{ fill, fontSize: f.size, fontWeight: f.weight ?? 400, fontFamily: f.mono ? s.mono : s.font }}>
      {children}
    </text>
  );
}

/** The outline, with the round corners or a decision's points. `cut` stops it at the header line. */
export function outline(type: FlowNode['type'], w: number, h: number, r: number, cut?: number): string {
  if (type === 'decision') {
    const tip = 14;
    if (cut === undefined) return `M${tip} 0H${w - tip}L${w} ${h / 2}L${w - tip} ${h}H${tip}L0 ${h / 2}Z`;
    const at = tip * (1 - Math.min(1, cut / (h / 2)));
    return `M${tip} 0H${w - tip}L${w - at} ${cut}H${at}Z`;
  }
  if (type === 'note' && cut === undefined) return `M${r} 0H${w - 16}L${w} 16V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;
  const bottom = cut ?? h;
  const b = cut === undefined ? r : 0;
  return `M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${bottom - b}${b ? `Q${w} ${bottom} ${w - b} ${bottom}` : ''}H${b}${b ? `Q0 ${bottom} 0 ${bottom - b}` : ''}V${r}Q0 0 ${r} 0Z`;
}

const HUES = ['#2563eb', '#7c3aed', '#0f766e', '#b45309', '#be185d', '#4d7c0f', '#0369a1', '#9f1239'];
export const personColor = (name: string): string => HUES[[...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
export const initials = (name: string): string => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
};

export interface NodeArtProps {
  n: FlowNode;
  l: NodeLayout;
  ports: Port[];
  people: FlowContent['people'];
  s?: Surface;
  /** Live values under the variables, while the sandbox is on. */
  live?: string;
}

export const NodeArt = memo(function NodeArt({ n, l, ports, people, s = LIVE, live }: NodeArtProps) {
  const meta = NODE_META[n.type];
  const c = colorsOf(n.look, meta.palette, s);
  const r = Math.min(RADIUS_PX[n.look.radius ?? 'soft'], l.h / 2);
  const pad = n.type === 'decision' ? PAD + 6 : PAD;
  const inner = n.w - pad * 2;
  const status = n.status && STATUS_META[n.status];
  const statusW = status ? textWidth(status.label, F.small) + 12 : 0;
  const names = n.assignees.map((id) => people[id]?.name).filter((x): x is string => !!x);
  const open = n.comments.filter((x) => !x.resolved).length;
  const Icon = meta.icon;
  const lines = (list: string[], y: number, h: number, f: Font, fill: string, x = pad) => list.map((t, i) => <T key={i} x={x} y={y + h * i + f.size} f={f} fill={fill} s={s}>{t}</T>);
  const varLine = (label: string, text: string, y: number, w: number) => (
    <>
      <T x={pad} y={y + 11} f={F.small} fill={c.muted} s={s}>{label}</T>
      <T x={pad + w} y={y + 11} f={F.key} fill={c.ink} s={s}>{text}</T>
    </>
  );
  let teamAt = pad;
  if (names.length === 1) teamAt += 24 + textWidth(clip(names[0], inner * 0.55, F.small), F.small) + 10;
  else if (names.length) teamAt += 18 + Math.min(names.length - 1, 4) * 13 + (names.length > 5 ? 22 : 0) + 8;
  return (
    <g>
      <path d={outline(n.type, n.w, l.h, r)} style={{ fill: s.card }} />
      <path d={outline(n.type, n.w, l.h, r)} style={{ fill: c.fill, stroke: c.border, strokeWidth: 1.25, strokeDasharray: DASH[n.look.line ?? 'solid'] }} />
      {n.type !== 'note' && <path d={outline(n.type, n.w, l.h, r, HEAD_H)} style={{ fill: mix(c.accent, 15, c.fill) }} />}
      {n.type === 'note' && <path d={`M${n.w - 16} 0V12Q${n.w - 16} 16 ${n.w - 12} 16H${n.w}Z`} style={{ fill: mix(c.accent, 30, c.fill) }} />}
      {n.type === 'subflow' && <path d={`M5 ${HEAD_H}V${l.h - 4}M${n.w - 5} ${HEAD_H}V${l.h - 4}`} style={{ stroke: c.border, strokeWidth: 1 }} />}
      <Icon x={pad} y={6} width={12} height={12} style={{ color: c.ink }} aria-hidden />
      <T x={pad + 17} y={16} f={F.head} fill={c.ink} s={s}>{meta.label}</T>
      {status && (
        <>
          <rect x={n.w - pad - statusW + (n.type === 'note' ? -10 : 0)} y={4} width={statusW} height={16} rx={8} style={{ fill: mix(status.color, 16, s.card) }} />
          <T x={n.w - pad - statusW / 2 + (n.type === 'note' ? -10 : 0)} y={15.5} anchor="middle" f={F.small} fill={mix(status.color, 78, s.text)} s={s}>{status.label}</T>
        </>
      )}
      {lines(l.title, l.titleY, 18, F.title, c.text)}
      {lines(l.sub, l.subY, 16, F.sub, c.muted)}
      {l.formula.length > 0 && (
        <>
          <rect x={pad} y={l.formulaY - 2} width={inner} height={l.formula.length * 16 + 8} rx={4} style={{ fill: mix(c.accent, 9, c.fill) }} />
          {lines(l.formula, l.formulaY + 2, 16, F.formula, c.text, pad + 7)}
        </>
      )}
      {l.items.map((t, i) => (
        <g key={i}>
          <circle cx={pad + 3} cy={l.itemsY + 17 * i + 8} r={1.75} style={{ fill: c.accent }} />
          <T x={pad + 13} y={l.itemsY + 17 * i + 12} f={F.sub} fill={c.text} s={s}>{t}</T>
        </g>
      ))}
      {l.more > 0 && <T x={pad + 13} y={l.itemsY + 17 * l.items.length + 12} f={F.small} fill={c.muted} s={s}>{`${l.more} more`}</T>}
      {l.reads && varLine('uses', l.reads, l.readsY, 30)}
      {l.makes && varLine('makes', live ? clip(live, inner - 38, F.key) : l.makes, l.makesY, 38)}
      {(['left', 'right'] as const).map((side) => {
        const own = ports.filter((p) => p.side === side);
        if (!own.some((p) => p.name)) return null;
        const max = ports.some((p) => p.name && p.side !== side && (p.side === 'left' || p.side === 'right')) ? inner / 2 - 6 : inner;
        return own.map((p, i) => (
          <T key={p.id} x={side === 'left' ? pad : n.w - pad} y={l.portsY + PORT_ROW * (i + 0.5) + 4} anchor={side === 'left' ? undefined : 'end'} f={F.small} fill={c.muted} s={s}>
            {clip(p.name, max, F.small)}
          </T>
        ));
      })}
      {l.hasFoot && (
        <g>
          <path d={`M${pad} ${l.footY + 1}H${n.w - pad}`} style={{ stroke: mix(c.accent, 18, c.fill), strokeWidth: 1 }} />
          {names.slice(0, 5).map((name, i) => (
            <g key={name + i}>
              <circle cx={pad + 9 + i * 13} cy={l.footY + 15} r={9} style={{ fill: personColor(name), stroke: s.card, strokeWidth: 1.5 }} />
              <T x={pad + 9 + i * 13} y={l.footY + 18} anchor="middle" f={{ size: 8, weight: 700 }} fill="#ffffff" s={s}>{initials(name)}</T>
            </g>
          ))}
          {names.length === 1 && <T x={pad + 24} y={l.footY + 19} f={F.small} fill={c.text} s={s}>{clip(names[0], inner * 0.55, F.small)}</T>}
          {names.length > 5 && <T x={pad + 74} y={l.footY + 19} f={F.small} fill={c.muted} s={s}>{`+${names.length - 5}`}</T>}
          {n.team && <T x={teamAt} y={l.footY + 19} f={F.small} fill={c.muted} s={s}>{clip(n.team, n.w - pad - teamAt - (n.comments.length ? 30 : 0), F.small)}</T>}
          {n.comments.length > 0 && (
            <>
              <MessageSquare x={n.w - pad - 26} y={l.footY + 9} width={12} height={12} style={{ color: open ? c.accent : c.muted }} aria-hidden />
              <T x={n.w - pad} y={l.footY + 19} anchor="end" f={F.small} fill={open ? c.ink : c.muted} s={s}>{String(open || n.comments.length)}</T>
            </>
          )}
        </g>
      )}
    </g>
  );
});

export const PortDots = memo(function PortDots({ n, ports, at, s = LIVE }: { n: FlowNode; ports: Port[]; at: { x: number; y: number }[]; s?: Surface }) {
  const c = colorsOf(n.look, NODE_META[n.type].palette, s);
  return (
    <>
      {ports.map((p, i) => (
        <g key={p.id} transform={`translate(${at[i].x - n.x} ${at[i].y - n.y})`}>
          <circle r={3.75} style={{ fill: p.dir === 'out' ? c.accent : s.card, stroke: c.accent, strokeWidth: 1.5 }} />
          {p.name && (p.side === 'top' || p.side === 'bottom') && (
            <T x={6} y={p.side === 'top' ? -6 : 14} f={{ size: 10 }} fill={s.muted} s={s}>{p.name}</T>
          )}
        </g>
      ))}
    </>
  );
});

export const FrameArt = memo(function FrameArt({ g, s = LIVE }: { g: FlowGroup; s?: Surface }) {
  const c = colorsOf(g.look, 'neutral', s, g.kind === 'frame' ? 0 : 5);
  const r = Math.min(g.look.radius ? RADIUS_PX[g.look.radius] : g.kind === 'swimlane' ? 4 : 10, g.h / 2);
  return (
    <g>
      <path d={outline('process', g.w, g.h, r)} style={{ fill: c.fill, fillOpacity: 0.75, stroke: c.border, strokeWidth: 1.25, strokeDasharray: DASH[g.look.line ?? (g.kind === 'group' ? 'dashed' : 'solid')] }} />
      <path d={outline('process', g.w, g.h, r, Math.min(GROUP_HEAD, g.h - r))} style={{ fill: mix(c.accent, 13, c.fill) }} />
      <ChevronDown x={10} y={10} width={14} height={14} style={{ color: c.ink }} aria-hidden />
      <T x={30} y={22} f={{ size: 13, weight: 600 }} fill={c.text} s={s}>{clip(g.title || 'Untitled', g.w - 44, { size: 13, weight: 600 })}</T>
      {g.description && g.w > 260 && <GroupNote g={g} s={s} muted={c.muted} />}
    </g>
  );
});

function GroupNote({ g, s, muted }: { g: FlowGroup; s: Surface; muted: string }) {
  const at = 30 + textWidth(clip(g.title || 'Untitled', g.w - 44, { size: 13, weight: 600 }), { size: 13, weight: 600 }) + 12;
  const room = g.w - at - 14;
  return room < 60 ? null : <T x={at} y={22} f={F.small} fill={muted} s={s}>{clip(g.description.replace(/\s+/g, ' '), room, F.small)}</T>;
}

export const CardArt = memo(function CardArt({ g, count, s = LIVE }: { g: FlowGroup; count: number; s?: Surface }) {
  const c = colorsOf(g.look, 'neutral', s, 9);
  const { w, h } = CARD;
  const title = { size: 13.5, weight: 600 };
  return (
    <g>
      <rect x={5} y={5} width={w} height={h} rx={9} style={{ fill: c.fill, stroke: c.border, strokeWidth: 1 }} />
      <rect width={w} height={h} rx={9} style={{ fill: s.card }} />
      <rect width={w} height={h} rx={9} style={{ fill: c.fill, stroke: c.border, strokeWidth: 1.25, strokeDasharray: DASH[g.look.line ?? 'solid'] }} />
      <ChevronRight x={10} y={11} width={14} height={14} style={{ color: c.ink }} aria-hidden />
      <T x={30} y={23} f={title} fill={c.text} s={s}>{clip(g.title || 'Untitled', w - 42, title)}</T>
      {wrap(g.description, w - 28, F.sub, 1).map((t) => <T key={t} x={14} y={45} f={F.sub} fill={c.muted} s={s}>{t}</T>)}
      <T x={14} y={h - 12} f={F.small} fill={c.ink} s={s}>{`${GROUP_META[g.kind]} · ${count} ${count === 1 ? 'step' : 'steps'}`}</T>
    </g>
  );
});

const LABEL: Font = { size: 11 };

export const edgeColor = (e: EdgeShape['edge'], s: Surface = LIVE): string => e.color ?? mix(CATEGORY_META[e.category].color, 80, s.text);

export const EdgeArt = memo(function EdgeArt({ e, moving = true, s = LIVE }: { e: EdgeShape; moving?: boolean; s?: Surface }) {
  const color = edgeColor(e.edge, s);
  const head = 7 + e.edge.width * 1.6;
  const arrow = (x: number, y: number, a: number) => <path d={`M0 0L${-head} ${head * 0.42}L${-head * 0.72} 0L${-head} ${-head * 0.42}Z`} transform={`translate(${x} ${y}) rotate(${a})`} style={{ fill: color }} />;
  return (
    <g>
      <path d={e.d} style={{ fill: 'none', stroke: color, strokeWidth: e.edge.width, strokeDasharray: DASH[e.edge.line], strokeLinecap: e.edge.line === 'dotted' ? 'round' : undefined }} />
      {e.edge.animated && moving && <path className="fs-pulse" d={e.d} style={{ fill: 'none', stroke: color, strokeWidth: e.edge.width + 2.5, strokeLinecap: 'round' }} />}
      {e.edge.arrow !== 'none' && arrow(e.end.x, e.end.y, e.endAngle)}
      {e.edge.arrow === 'bidirectional' && arrow(e.start.x, e.start.y, e.startAngle)}
    </g>
  );
});

export const EdgeLabel = memo(function EdgeLabel({ e, s = LIVE }: { e: EdgeShape; s?: Surface }) {
  const text = clip(e.edge.label.replace(/\s+/g, ' '), 220, LABEL);
  if (!text) return null;
  const w = textWidth(text, LABEL) + 14;
  return (
    <g transform={`translate(${e.mid.x} ${e.mid.y})`}>
      <rect x={-w / 2} y={-10} width={w} height={20} rx={10} style={{ fill: s.card, stroke: mix(edgeColor(e.edge, s), 40, s.border), strokeWidth: 1 }} />
      <T x={0} y={4} anchor="middle" f={LABEL} fill={s.text} s={s}>{text}</T>
    </g>
  );
});
