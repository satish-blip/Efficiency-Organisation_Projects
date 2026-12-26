/** Exports made of text: the AI agent spec (Markdown), Mermaid, and the variable registry (CSV). */
import { ancestors, edgesAt, portsOf } from '../graph';
import { CATEGORY_META, GROUP_META, NODE_META, PALETTES, STATUS_META, VAR_TYPE_META } from '../looks';
import { lint } from '../lint';
import type { FlowContent, FlowNode, ID, Variable } from '../types';
import { values } from '../types';
import { evaluateAll, formatValue, impact, usage, varsMadeBy, varsReadBy } from '../variables';

/** Steps in the order the flow runs, as far as it has one. */
export function inFlowOrder(flow: FlowContent): FlowNode[] {
  const left = new Set(Object.keys(flow.nodes));
  const into = new Map<ID, number>();
  const real = values(flow.edges).filter((e) => e.from !== e.to);
  for (const e of real) into.set(e.to, (into.get(e.to) ?? 0) + 1);
  const byPlace = (a: ID, b: ID) => flow.nodes[a].x - flow.nodes[b].x || flow.nodes[a].y - flow.nodes[b].y;
  const out: FlowNode[] = [];
  let ready = [...left].filter((id) => !into.get(id)).sort(byPlace);
  while (left.size) {
    // Only a loop is left: go in where it starts on the canvas.
    if (!ready.length) ready = [[...left].sort(byPlace)[0]];
    const id = ready.shift()!;
    if (!left.delete(id)) continue;
    out.push(flow.nodes[id]);
    const next: ID[] = [];
    for (const e of edgesAt(flow, id)) {
      if (e.from !== id || e.to === id) continue;
      into.set(e.to, into.get(e.to)! - 1);
      if (!into.get(e.to) && left.has(e.to)) next.push(e.to);
    }
    ready.push(...next.sort(byPlace));
  }
  return out;
}

const line = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
const cell = (s: string) => line(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|') || ' ';
const code = (s: string) => (s.includes('`') ? `\`\` ${line(s)} \`\`` : `\`${line(s)}\``);

export function markdown(flow: FlowContent): string {
  const nodes = inFlowOrder(flow);
  const steps = nodes.filter((n) => n.type !== 'note');
  const no = new Map(steps.map((n, i) => [n.id, `S${i + 1}`]));
  const ref = (id: ID) => `${no.get(id) ? `${no.get(id)} ` : ''}${line(flow.nodes[id].title) || 'Untitled'}`;
  const live = evaluateAll(flow);
  const u = usage(flow);
  const out: string[] = [`# ${line(flow.meta.name)}`, ''];
  const p = (...l: string[]) => out.push(...l);
  if (flow.meta.description) p(flow.meta.description, '');
  p(
    'This is a specification exported from a flowchart. Build what it describes.', '',
    '- Follow the steps in order. A step is ready once everything that leads into it is done.',
    '- Treat “Instructions” under a step as requirements for that step.',
    '- Use the variable keys below as names, and the formulas exactly as written.',
    '- Ask before you guess where something is missing or contradicts itself.', '',
  );

  const groups = values(flow.groups);
  if (groups.length) {
    p('## Groups', '');
    const show = (parent: ID | null, indent: string) => {
      for (const g of groups.filter((x) => x.parentId === parent)) {
        const own = steps.filter((n) => n.groupId === g.id).map((n) => no.get(n.id));
        p(`${indent}- **${line(g.title)}** (${GROUP_META[g.kind].toLowerCase()})${g.description ? `: ${line(g.description)}` : ''}${own.length ? `. Steps: ${own.join(', ')}` : ''}`);
        show(g.id, `${indent}  `);
      }
    };
    show(null, '');
    p('');
  }

  p('## Steps', '');
  for (const n of steps) {
    p(`### ${no.get(n.id)}. ${line(n.title) || 'Untitled'}`, '');
    const facts = [`Type: ${NODE_META[n.type].label}`];
    if (n.status) facts.push(`Status: ${STATUS_META[n.status].label}`);
    const around = ancestors(flow, n.groupId).reverse().map((g) => line(g.title));
    if (around.length) facts.push(`Group: ${around.join(' › ')}`);
    const who = n.assignees.map((id) => flow.people[id]?.name).filter(Boolean);
    if (who.length) facts.push(`People: ${who.join(', ')}`);
    if (n.team) facts.push(`Team: ${n.team}`);
    p(facts.join(' · '), '');
    if (n.subtitle) p(n.subtitle, '');
    if (n.formula) p('```', n.formula, '```', '');
    if (n.items.length) p(...n.items.map((i) => `- ${line(i.text)}`), '');
    const ports = portsOf(flow, n.id).filter((x) => x.name);
    for (const dir of ['in', 'out'] as const) {
      const names = ports.filter((x) => x.dir === dir).map((x) => line(x.name));
      if (names.length) p(`${dir === 'in' ? 'Input' : 'Output'} ports: ${names.join(', ')}  `);
    }
    const reads = varsReadBy(flow, n).map((v) => code(v.key));
    const makes = varsMadeBy(flow, n).map((v) => code(v.key));
    if (reads.length) p(`Uses: ${reads.join(', ')}  `);
    if (makes.length) p(`Produces: ${makes.join(', ')}  `);
    const after = edgesAt(flow, n.id).filter((e) => e.from === n.id && no.has(e.to));
    if (after.length) p(`Leads to: ${after.map((e) => `${ref(e.to)}${e.label ? ` (${line(e.label)})` : ''}`).join('; ')}`);
    if (ports.length || reads.length || makes.length || after.length) p('');
    if (n.notes) p('Notes:', '', ...n.notes.split('\n').map((l) => `> ${l}`), '');
    if (n.aiInstructions) p('Instructions:', '', ...n.aiInstructions.split('\n').map((l) => `> ${l}`), '');
    const open = n.comments.filter((c) => !c.resolved);
    if (open.length) p('Open review comments:', '', ...open.map((c) => `- ${c.author ? `${c.author}: ` : ''}${line(c.text)}`), '');
  }

  const edges = values(flow.edges).filter((e) => no.has(e.from) && no.has(e.to));
  if (edges.length) {
    p('## Connections', '', '| From | To | Kind | Label |', '| --- | --- | --- | --- |');
    const end = (id: ID, port: ID) => cell(`${ref(id)}${flow.ports[port]?.name ? ` [${flow.ports[port].name}]` : ''}`);
    for (const e of edges) p(`| ${end(e.from, e.fromPort)} | ${end(e.to, e.toPort)} | ${CATEGORY_META[e.category].label}${e.arrow === 'bidirectional' ? ', both ways' : ''} | ${cell(e.label)} |`);
    p('');
  }

  const vars = values(flow.variables);
  if (vars.length) {
    p('## Variables', '', '| Key | Meaning | Type | Value | Formula | Produced by | Used by |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const v of vars) {
      const now = live.get(v.id)!;
      const shown = v.formula && now.ok ? formatValue(v, now.n) : [v.value, v.value.endsWith(v.unit) ? '' : v.unit].filter(Boolean).join(' ');
      p(`| ${code(v.key)} | ${cell([v.label, v.category && `(${v.category})`].filter(Boolean).join(' '))} | ${VAR_TYPE_META[v.type]} | ${cell(shown)} | ${v.formula ? cell(code(v.formula)) : ' '} | ${v.sourceId ? cell(ref(v.sourceId)) : ' '} | ${cell([...(u.readers.get(v.id) ?? [])].map(ref).join('; '))} |`);
    }
    p('');
  }
  const notes = nodes.filter((n) => n.type === 'note');
  if (notes.length) p('## Notes on the canvas', '', ...notes.map((n) => `- ${[n.title, n.subtitle, n.notes].filter(Boolean).map(line).join(': ')}`), '');
  const issues = lint(flow).filter((i) => i.level !== 'info');
  if (issues.length) p('## Known gaps', '', ...issues.map((i) => `- ${line(i.text)}`), '');
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

/* ------------------------------------------------------------------ Mermaid */

export function mermaid(flow: FlowContent): string {
  const ids = new Map<ID, string>();
  Object.keys(flow.nodes).forEach((id, i) => ids.set(id, `n${i + 1}`));
  Object.keys(flow.groups).forEach((id, i) => ids.set(id, `g${i + 1}`));
  const q = (s: string) => `"${s.trim().replace(/&/g, '&amp;').replace(/"/g, '#quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n+/g, '<br/>') || ' '}"`;
  const wrapIn: Record<FlowNode['type'], [string, string]> = { process: ['[', ']'], screen: ['(', ')'], calculation: ['[[', ']]'], decision: ['{', '}'], data: ['[(', ')]'], output: ['([', '])'], note: ['>', ']'], subflow: ['[[', ']]'] };
  const sideways = values(flow.ports).filter((p) => p.side === 'left' || p.side === 'right').length * 2 >= values(flow.ports).length;
  const out = [`flowchart ${sideways ? 'LR' : 'TB'}`];
  const draw = (parent: ID | null, pad: string) => {
    for (const n of values(flow.nodes)) {
      if (n.groupId !== parent) continue;
      const [a, b] = wrapIn[n.type];
      out.push(`${pad}${ids.get(n.id)}${a}${q([n.title, n.subtitle].filter(Boolean).join('\n'))}${b}`);
    }
    for (const g of values(flow.groups)) {
      if (g.parentId !== parent) continue;
      out.push(`${pad}subgraph ${ids.get(g.id)}[${q(g.title)}]`);
      draw(g.id, `${pad}  `);
      out.push(`${pad}end`);
    }
  };
  draw(null, '  ');
  for (const e of values(flow.edges)) {
    const [head, tail] = [e.arrow === 'none' ? '' : '>', e.arrow === 'bidirectional' ? '<' : ''];
    const body = e.line === 'solid' ? (e.width >= 2.5 ? '==' : '--') : '-.-';
    const end = head || (e.line === 'solid' ? body[0] : '');
    out.push(`  ${ids.get(e.from)} ${tail}${body}${end}${e.label.trim() ? `|${q(e.label)}|` : ''} ${ids.get(e.to)}`);
  }
  const colours = new Map<string, string[]>();
  for (const n of values(flow.nodes)) {
    const accent = n.look.accent ?? PALETTES[n.look.palette ?? NODE_META[n.type].palette].accent;
    (colours.get(accent) ?? colours.set(accent, []).get(accent)!).push(ids.get(n.id)!);
  }
  let c = 0;
  for (const [accent, list] of colours) {
    out.push(`  classDef c${++c} stroke:${accent},stroke-width:1.5px`, `  class ${list.join(',')} c${c}`);
  }
  return `${out.join('\n')}\n`;
}

/* ------------------------------------------------------------------ CSV */

/** Excel runs a cell that starts with = + - or @ as a formula. A leading apostrophe keeps it as text. */
const safe = (s: string) => (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-[\d.,]+%?$/.test(s)) ? `'${s}` : s);
const csvCell = (s: string) => (/[",\n\r]/.test(safe(s)) ? `"${safe(s).replace(/"/g, '""')}"` : safe(s));

export const REGISTRY_COLUMNS = ['Key', 'Label', 'Category', 'Type', 'Value', 'Unit', 'Formula', 'Worked-out value', 'Depends on', 'Produced by', 'Used by', 'Downstream variables', 'Downstream steps'];

export function registryRows(flow: FlowContent): string[][] {
  const u = usage(flow);
  const live = evaluateAll(flow);
  const names = (ids: Iterable<ID> | undefined) => [...(ids ?? [])].map((id) => flow.nodes[id]?.title || 'Untitled').join('; ');
  const keys = (ids: Iterable<ID> | undefined) => [...(ids ?? [])].map((id) => flow.variables[id].key).join('; ');
  return values(flow.variables).map((v: Variable) => {
    const now = live.get(v.id)!;
    const far = impact(flow, v.id);
    return [v.key, v.label, v.category, VAR_TYPE_META[v.type], v.value, v.unit, v.formula, now.ok ? formatValue(v, now.n) : '', keys(u.inputs.get(v.id)), v.sourceId ? names([v.sourceId]) : '', names(u.readers.get(v.id)), keys(far.variables), names(far.nodes)];
  });
}

export const registryCsv = (flow: FlowContent): string => `\uFEFF${[REGISTRY_COLUMNS, ...registryRows(flow)].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
