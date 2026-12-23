import { goalProgress } from '@/lib/metrics';
import { getNoteLinks, parseNoteLinks, type NoteEntity, type NoteEntityKind } from '@/lib/noteLinks';
import { resolveTaskColor } from '@/lib/constants';
import type { Goal, Note, Priority, Project, Task, TaskStatus } from '@/types/models';
import type { Person, TeamUnit } from '@/types/team';

export type MindMapLayoutMode = 'balanced' | 'tree';

export interface MindMapNode {
  key: string;
  kind: NoteEntityKind;
  id: string;
  label: string;
  subtitle?: string;
  color: string;
  islandId: string;
  depth: 0 | 1 | 2 | 3;
  side: 'center' | 'left' | 'right';
  x: number;
  y: number;
  w: number;
  h: number;
  progress?: number;
  priority?: Priority;
  status?: TaskStatus;
  done?: boolean;
  hiddenCount: number;
  childCount: number;
  tagCount?: number;
  degree: number;
}

export interface MindMapEdge {
  id: string;
  from: string;
  to: string;
  color: string;
  kind: 'branch' | 'inline' | 'cross';
  depth?: number;
  lineText?: string;
  sameIsland: boolean;
}

export interface MindMapIsland {
  id: string;
  title: string;
  subtitle: string;
  category?: string;
  color: string;
  isStandalone: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  progress?: number;
  itemCount: number;
}

export interface MindMapLayoutResult {
  islands: MindMapIsland[];
  nodes: MindMapNode[];
  edges: MindMapEdge[];
  canvasW: number;
  canvasH: number;
}

export interface MindMapLayoutInput {
  goals: Goal[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  people?: Person[];
  teamUnits?: TeamUnit[];
  entities: NoteEntity[];
  progress: Map<string, number>;
  layout: MindMapLayoutMode;
  showKinds: Record<NoteEntityKind, boolean>;
  onlyConnected: boolean;
  showHierarchy: boolean;
  search: string;
  collapsed: ReadonlySet<string>;
  goalFilterId: string | null;
}

export const STANDALONE_ISLAND_ID = '__standalone__';
export const TEAM_ISLAND_ID = '__team__';

const NODE_SIZE: Record<NoteEntityKind, { w: number; h: number }> = {
  goal: { w: 220, h: 66 },
  project: { w: 200, h: 56 },
  task: { w: 196, h: 46 },
  note: { w: 192, h: 54 },
  person: { w: 184, h: 48 },
  team: { w: 192, h: 52 },
};

const V_GAP = 14;
const H_GAP_L1 = 56;
const H_GAP_L2 = 44;
const H_GAP_L3 = 38;
const PAD_X = 34;
const PAD_TOP = 54;
const PAD_BOTTOM = 28;
const ISLAND_GAP_X = 72;
const ISLAND_GAP_Y = 68;
const CANVAS_MARGIN = 64;

interface DraftNode {
  key: string;
  kind: NoteEntityKind;
  id: string;
  label: string;
  subtitle?: string;
  color: string;
  islandId: string;
  parentKey: string | null;
  depth: 0 | 1 | 2 | 3;
  w: number;
  h: number;
  progress?: number;
  priority?: Priority;
  status?: TaskStatus;
  done?: boolean;
  tagCount?: number;
  children: DraftNode[];
}

function countDescendants(node: DraftNode): number {
  let count = 0;
  for (const c of node.children) {
    count += 1 + countDescendants(c);
  }
  return count;
}

function subtreeHeight(node: DraftNode, collapsed: ReadonlySet<string>): number {
  if (collapsed.has(node.key) || node.children.length === 0) return node.h;
  let sum = 0;
  for (const c of node.children) sum += subtreeHeight(c, collapsed);
  sum += (node.children.length - 1) * V_GAP;
  return Math.max(node.h, sum);
}

function hGapForDepth(depth: number): number {
  if (depth <= 1) return H_GAP_L1;
  if (depth === 2) return H_GAP_L2;
  return H_GAP_L3;
}

export function computeMindMapLayout(input: MindMapLayoutInput): MindMapLayoutResult {
  const {
    goals,
    projects,
    tasks,
    notes,
    people = [],
    teamUnits = [],
    entities,
    progress,
    layout,
    showKinds,
    onlyConnected,
    showHierarchy,
    search,
    collapsed,
    goalFilterId,
  } = input;

  const visibleGoals = goalFilterId ? goals.filter((g) => g.id === goalFilterId) : goals;
  const goalById = new Map(visibleGoals.map((g) => [g.id, g]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  // Map each project to its primary Goal (first visible goal referencing it) and any secondary Goals
  const projectPrimaryGoal = new Map<string, string>();
  const secondaryGoalProjectLinks: { goalId: string; projectId: string; color: string }[] = [];
  for (const g of visibleGoals) {
    for (const pid of g.projectIds) {
      if (!projectById.has(pid)) continue;
      if (!projectPrimaryGoal.has(pid)) {
        projectPrimaryGoal.set(pid, g.id);
      } else if (projectPrimaryGoal.get(pid) !== g.id) {
        secondaryGoalProjectLinks.push({ goalId: g.id, projectId: pid, color: g.color });
      }
    }
  }

  // A sub-project hangs from its parent project, at any depth, and belongs to the parent's goal unless
  // it is linked to a goal of its own. Two projects that name each other as parent are both kept.
  const parentProject = new Map<string, string>();
  for (const p of projects) {
    const parent = p.parentProjectId;
    if (!parent || parent === p.id || !projectById.has(parent)) continue;
    let up: string | undefined = parent;
    while (up && up !== p.id) up = parentProject.get(up);
    if (!up) parentProject.set(p.id, parent);
  }
  const projectsTopDown: Project[] = [];
  {
    const kids = new Map<string, Project[]>();
    for (const p of projects) {
      const parent = parentProject.get(p.id);
      if (!parent) projectsTopDown.push(p);
      else if (kids.has(parent)) kids.get(parent)!.push(p);
      else kids.set(parent, [p]);
    }
    for (let i = 0; i < projectsTopDown.length; i++) {
      const p = projectsTopDown[i];
      const parentGoal = projectPrimaryGoal.get(parentProject.get(p.id) ?? '');
      if (parentGoal && !projectPrimaryGoal.has(p.id)) projectPrimaryGoal.set(p.id, parentGoal);
      projectsTopDown.push(...(kids.get(p.id) ?? []));
    }
  }

  // Parse all inline note links once
  const noteInlineLinks = new Map<string, ReturnType<typeof parseNoteLinks>>();
  for (const n of notes) {
    noteInlineLinks.set(n.id, parseNoteLinks(n.content, entities));
  }

  // Build draft nodes keyed by `kind:id`
  const draftMap = new Map<string, DraftNode>();

  const taskCountByProject = new Map<string, { total: number; done: number }>();
  const taskCountByGoal = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    if (t.projectId) {
      const s = taskCountByProject.get(t.projectId) ?? { total: 0, done: 0 };
      s.total += 1;
      if (t.status === 'done') s.done += 1;
      taskCountByProject.set(t.projectId, s);
      const gid = projectPrimaryGoal.get(t.projectId);
      if (gid) {
        const gs = taskCountByGoal.get(gid) ?? { total: 0, done: 0 };
        gs.total += 1;
        if (t.status === 'done') gs.done += 1;
        taskCountByGoal.set(gid, gs);
      }
    } else if (t.goalId) {
      const gs = taskCountByGoal.get(t.goalId) ?? { total: 0, done: 0 };
      gs.total += 1;
      if (t.status === 'done') gs.done += 1;
      taskCountByGoal.set(t.goalId, gs);
    }
  }

  // 1. Goals
  if (showKinds.goal) {
    for (const g of visibleGoals) {
      const pct = goalProgress(g, projects, progress, tasks);
      const stats = taskCountByGoal.get(g.id) ?? { total: 0, done: 0 };
      const key = `goal:${g.id}`;
      draftMap.set(key, {
        key,
        kind: 'goal',
        id: g.id,
        label: g.title,
        subtitle: `${pct}% · ${stats.total} task${stats.total === 1 ? '' : 's'}`,
        color: g.color,
        islandId: key,
        parentKey: null,
        depth: 0,
        ...NODE_SIZE.goal,
        progress: pct,
        children: [],
      });
    }
  }

  // 2. Projects
  if (showKinds.project) {
    for (const p of projectsTopDown) {
      const primaryGid = projectPrimaryGoal.get(p.id);
      if (goalFilterId && primaryGid !== goalFilterId) continue;
      const parentId = parentProject.get(p.id);
      const parent = showHierarchy && parentId && projectPrimaryGoal.get(parentId) === primaryGid ? draftMap.get(`project:${parentId}`) : undefined;
      const parentKey = parent?.key ?? (showHierarchy && primaryGid && draftMap.has(`goal:${primaryGid}`) ? `goal:${primaryGid}` : null);
      const islandId = primaryGid && goalById.has(primaryGid) ? `goal:${primaryGid}` : STANDALONE_ISLAND_ID;
      const pct = progress.get(p.id) ?? p.progress;
      const stats = taskCountByProject.get(p.id) ?? { total: 0, done: 0 };
      const key = `project:${p.id}`;
      draftMap.set(key, {
        key,
        kind: 'project',
        id: p.id,
        label: p.name,
        subtitle: `${stats.done}/${stats.total} done`,
        color: p.color,
        islandId,
        parentKey,
        depth: parent ? (Math.min(3, parent.depth + 1) as 1 | 2 | 3) : parentKey ? 1 : 0,
        ...NODE_SIZE.project,
        progress: pct,
        children: [],
      });
    }
  }

  // 3. Tasks
  if (showKinds.task) {
    for (const t of tasks) {
      const projGid = t.projectId ? projectPrimaryGoal.get(t.projectId) : undefined;
      const directGid = t.goalId && goalById.has(t.goalId) ? t.goalId : undefined;
      const resolvedGid = projGid ?? directGid;
      if (goalFilterId && resolvedGid !== goalFilterId) continue;

      let parentKey: string | null = null;
      let depth: 0 | 1 | 2 | 3 = 0;
      if (showHierarchy) {
        if (t.projectId && draftMap.has(`project:${t.projectId}`)) {
          parentKey = `project:${t.projectId}`;
          depth = Math.min(3, draftMap.get(parentKey)!.depth + 1) as 1 | 2 | 3;
        } else if (resolvedGid && draftMap.has(`goal:${resolvedGid}`)) {
          parentKey = `goal:${resolvedGid}`;
          depth = 1;
        }
      }
      const islandId = resolvedGid && goalById.has(resolvedGid) ? `goal:${resolvedGid}` : STANDALONE_ISLAND_ID;
      const color = resolveTaskColor(t, projectById, goalById);
      const key = `task:${t.id}`;
      draftMap.set(key, {
        key,
        kind: 'task',
        id: t.id,
        label: t.title,
        color,
        islandId,
        parentKey,
        depth,
        ...NODE_SIZE.task,
        priority: t.priority,
        status: t.status,
        done: t.status === 'done',
        children: [],
      });
    }
  }

  // 3b. Teams & People (when Team mode is active and not filtered to a single Goal)
  if (!goalFilterId && showKinds.team) {
    for (const u of teamUnits) {
      const key = `team:${u.id}`;
      draftMap.set(key, {
        key,
        kind: 'team',
        id: u.id,
        label: u.name,
        subtitle: 'Team unit',
        color: '#14b8a6',
        islandId: TEAM_ISLAND_ID,
        parentKey: null,
        depth: 0,
        ...NODE_SIZE.team,
        children: [],
      });
    }
  }
  if (!goalFilterId && showKinds.person) {
    for (const p of people) {
      const key = `person:${p.id}`;
      const parentKey = showHierarchy && p.team_id && draftMap.has(`team:${p.team_id}`) ? `team:${p.team_id}` : null;
      draftMap.set(key, {
        key,
        kind: 'person',
        id: p.id,
        label: p.name,
        subtitle: p.job_title || undefined,
        color: '#0ea5e9',
        islandId: TEAM_ISLAND_ID,
        parentKey,
        depth: parentKey ? 1 : 0,
        ...NODE_SIZE.person,
        children: [],
      });
    }
  }

  // 4. Notes
  if (showKinds.note) {
    for (const n of notes) {
      const nl = getNoteLinks(n);
      let anchorKey: string | null = null;
      if (nl.taskIds[0] && draftMap.has(`task:${nl.taskIds[0]}`)) anchorKey = `task:${nl.taskIds[0]}`;
      else if (nl.projectIds[0] && draftMap.has(`project:${nl.projectIds[0]}`)) anchorKey = `project:${nl.projectIds[0]}`;
      else if (nl.goalIds[0] && draftMap.has(`goal:${nl.goalIds[0]}`)) anchorKey = `goal:${nl.goalIds[0]}`;
      else if (nl.personIds[0] && draftMap.has(`person:${nl.personIds[0]}`)) anchorKey = `person:${nl.personIds[0]}`;
      else if (nl.teamUnitIds[0] && draftMap.has(`team:${nl.teamUnitIds[0]}`)) anchorKey = `team:${nl.teamUnitIds[0]}`;
      else {
        // Fall back to first resolved inline [[...]] target
        const links = noteInlineLinks.get(n.id) ?? [];
        for (const l of links) {
          if (!l.target) continue;
          const k = `${l.target.kind}:${l.target.id}`;
          if (draftMap.has(k)) {
            anchorKey = k;
            break;
          }
        }
      }

      const anchor = anchorKey ? draftMap.get(anchorKey) : undefined;
      const islandId = anchor ? anchor.islandId : STANDALONE_ISLAND_ID;
      if (goalFilterId && islandId !== `goal:${goalFilterId}`) continue;

      const parentKey = anchor ? anchor.key : null;
      const depth = anchor ? (Math.min(3, anchor.depth + 1) as 1 | 2 | 3) : 0;
      const key = `note:${n.id}`;
      draftMap.set(key, {
        key,
        kind: 'note',
        id: n.id,
        label: n.title || 'Untitled note',
        subtitle: n.tags.length > 0 ? `#${n.tags[0]}` : undefined,
        color: '#d97706',
        islandId,
        parentKey,
        depth,
        ...NODE_SIZE.note,
        tagCount: n.tags.length,
        children: [],
      });
    }
  }

  // Collect all candidate edges (branch, inline, cross)
  const allEdges: MindMapEdge[] = [];
  const seenEdge = new Set<string>();
  const addEdge = (e: MindMapEdge) => {
    if (e.from === e.to) return;
    if (!draftMap.has(e.from) || !draftMap.has(e.to)) return;
    const sig = `${e.from}|${e.to}|${e.kind}|${e.lineText ?? ''}`;
    if (seenEdge.has(sig)) return;
    seenEdge.add(sig);
    allEdges.push(e);
  };

  // Branch edges from parentKey
  for (const node of draftMap.values()) {
    if (node.parentKey && draftMap.has(node.parentKey)) {
      const parent = draftMap.get(node.parentKey)!;
      addEdge({
        id: `branch:${parent.key}->${node.key}`,
        from: parent.key,
        to: node.key,
        color: node.kind === 'note' ? '#d97706' : parent.color,
        kind: 'branch',
        depth: node.depth,
        sameIsland: parent.islandId === node.islandId,
      });
    }
  }

  // Secondary Goal -> Project cross-island edges
  if (showHierarchy) {
    for (const sec of secondaryGoalProjectLinks) {
      const from = `goal:${sec.goalId}`;
      const to = `project:${sec.projectId}`;
      if (draftMap.has(from) && draftMap.has(to)) {
        addEdge({
          id: `cross:${from}->${to}`,
          from,
          to,
          color: sec.color,
          kind: 'cross',
          sameIsland: false,
        });
      }
    }
  }

  // Inline [[...]] note links
  for (const n of notes) {
    const nKey = `note:${n.id}`;
    const nDraft = draftMap.get(nKey);
    if (!nDraft) continue;
    const links = noteInlineLinks.get(n.id) ?? [];
    for (const link of links) {
      if (!link.target) continue;
      const tKey = `${link.target.kind}:${link.target.id}`;
      const tDraft = draftMap.get(tKey);
      if (!tDraft) continue;
      addEdge({
        id: `inline:${nKey}->${tKey}:${link.lineNumber}`,
        from: nKey,
        to: tKey,
        color: link.target.color || '#6366f1',
        kind: 'inline',
        lineText: link.lineText,
        sameIsland: nDraft.islandId === tDraft.islandId,
      });
    }
  }

  // Compute degree before filtering
  const degreeMap = new Map<string, number>();
  for (const e of allEdges) {
    degreeMap.set(e.from, (degreeMap.get(e.from) ?? 0) + 1);
    degreeMap.set(e.to, (degreeMap.get(e.to) ?? 0) + 1);
  }

  // Apply search & onlyConnected filters (preserving ancestors up to Goal root for search matches)
  const q = search.trim().toLowerCase();
  const keptKeys = new Set<string>();
  for (const node of draftMap.values()) {
    if (onlyConnected && (degreeMap.get(node.key) ?? 0) === 0) continue;
    if (q) {
      const match =
        node.label.toLowerCase().includes(q) ||
        (node.subtitle?.toLowerCase().includes(q) ?? false);
      if (!match) continue;
      // Keep this node and all its ancestors
      let cur: DraftNode | undefined = node;
      while (cur) {
        keptKeys.add(cur.key);
        cur = cur.parentKey ? draftMap.get(cur.parentKey) : undefined;
      }
    } else {
      keptKeys.add(node.key);
    }
  }

  // Wire up children arrays for kept nodes
  for (const key of keptKeys) {
    const node = draftMap.get(key)!;
    node.children = [];
  }
  for (const key of keptKeys) {
    const node = draftMap.get(key)!;
    if (node.parentKey && keptKeys.has(node.parentKey)) {
      draftMap.get(node.parentKey)!.children.push(node);
    }
  }

  // Sort children cleanly: projects first, then tasks, then people, then notes
  const kindRank: Record<NoteEntityKind, number> = { goal: 0, team: 0, project: 1, person: 1, task: 2, note: 3 };
  for (const key of keptKeys) {
    draftMap.get(key)!.children.sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || a.label.localeCompare(b.label));
  }

  // Group kept roots by island
  interface BuiltIsland {
    meta: Omit<MindMapIsland, 'x' | 'y'>;
    localNodes: MindMapNode[];
  }
  const builtIslands: BuiltIsland[] = [];

  const placeTreeSubtree = (
    node: DraftNode,
    cx: number,
    cy: number,
    side: 'center' | 'left' | 'right',
    out: MindMapNode[],
  ) => {
    const isCollapsed = collapsed.has(node.key);
    const totalDesc = countDescendants(node);
    out.push({
      key: node.key,
      kind: node.kind,
      id: node.id,
      label: node.label,
      subtitle: node.subtitle,
      color: node.color,
      islandId: node.islandId,
      depth: node.depth,
      side,
      x: cx,
      y: cy,
      w: node.w,
      h: node.h,
      progress: node.progress,
      priority: node.priority,
      status: node.status,
      done: node.done,
      hiddenCount: isCollapsed ? totalDesc : 0,
      childCount: node.children.length,
      tagCount: node.tagCount,
      degree: degreeMap.get(node.key) ?? 0,
    });
    if (isCollapsed || node.children.length === 0) return;

    const dir = side === 'left' ? -1 : 1;
    const heights = node.children.map((c) => subtreeHeight(c, collapsed));
    const totalH = heights.reduce((a, b) => a + b, 0) + (node.children.length - 1) * V_GAP;
    let cursorY = cy - totalH / 2;

    node.children.forEach((child, idx) => {
      const ch = heights[idx];
      const gap = hGapForDepth(child.depth);
      const childX = cx + dir * (node.w / 2 + gap + child.w / 2);
      const childY = cursorY + ch / 2;
      placeTreeSubtree(child, childX, childY, dir < 0 ? 'left' : 'right', out);
      cursorY += ch + V_GAP;
    });
  };

  // Build each Goal island in Goal order
  for (const g of visibleGoals) {
    const gKey = `goal:${g.id}`;
    const root = keptKeys.has(gKey) ? draftMap.get(gKey) : undefined;
    const islandRoots: DraftNode[] = [];
    if (root) {
      islandRoots.push(root);
    } else {
      // If goals are hidden via kind filter, still group this goal's items into its island
      for (const key of keptKeys) {
        const n = draftMap.get(key)!;
        if (n.islandId === gKey && (!n.parentKey || !keptKeys.has(n.parentKey))) {
          islandRoots.push(n);
        }
      }
    }
    if (islandRoots.length === 0) continue;

    const localNodes: MindMapNode[] = [];
    if (root && layout === 'balanced') {
      const isCollapsed = collapsed.has(root.key);
      const totalDesc = countDescendants(root);
      const children = isCollapsed ? [] : root.children;

      // Partition Level-1 children into right and left sides
      const rightKids: DraftNode[] = [];
      const leftKids: DraftNode[] = [];
      if (children.length <= 2) {
        rightKids.push(...children);
      } else {
        const sorted = [...children].sort((a, b) => subtreeHeight(b, collapsed) - subtreeHeight(a, collapsed));
        let rH = 0;
        let lH = 0;
        for (const c of sorted) {
          const h = subtreeHeight(c, collapsed) + V_GAP;
          if (rH <= lH) {
            rightKids.push(c);
            rH += h;
          } else {
            leftKids.push(c);
            lH += h;
          }
        }
      }

      localNodes.push({
        key: root.key,
        kind: root.kind,
        id: root.id,
        label: root.label,
        subtitle: root.subtitle,
        color: root.color,
        islandId: root.islandId,
        depth: 0,
        side: 'center',
        x: 0,
        y: 0,
        w: root.w,
        h: root.h,
        progress: root.progress,
        hiddenCount: isCollapsed ? totalDesc : 0,
        childCount: root.children.length,
        degree: degreeMap.get(root.key) ?? 0,
      });

      const placeSide = (kids: DraftNode[], side: 'left' | 'right') => {
        if (kids.length === 0) return;
        const dir = side === 'left' ? -1 : 1;
        const heights = kids.map((c) => subtreeHeight(c, collapsed));
        const totalH = heights.reduce((a, b) => a + b, 0) + (kids.length - 1) * V_GAP;
        let cursorY = -totalH / 2;
        kids.forEach((child, idx) => {
          const ch = heights[idx];
          const childX = dir * (root.w / 2 + H_GAP_L1 + child.w / 2);
          const childY = cursorY + ch / 2;
          placeTreeSubtree(child, childX, childY, side, localNodes);
          cursorY += ch + V_GAP;
        });
      };

      placeSide(rightKids, 'right');
      placeSide(leftKids, 'left');
    } else {
      // Tree mode (or Goal hidden): stack roots vertically flowing right
      let yCursor = 0;
      for (const r of islandRoots) {
        const h = subtreeHeight(r, collapsed);
        placeTreeSubtree(r, 0, yCursor + h / 2, 'right', localNodes);
        yCursor += h + V_GAP * 1.5;
      }
    }

    // Normalize localNodes to island local coordinates (0..w, 0..h)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of localNodes) {
      minX = Math.min(minX, n.x - n.w / 2);
      maxX = Math.max(maxX, n.x + n.w / 2);
      minY = Math.min(minY, n.y - n.h / 2);
      maxY = Math.max(maxY, n.y + n.h / 2);
    }
    const shiftX = -minX + PAD_X;
    const shiftY = -minY + PAD_TOP;
    for (const n of localNodes) {
      n.x += shiftX;
      n.y += shiftY;
    }
    const islandW = Math.max(290, maxX - minX + PAD_X * 2);
    const islandH = Math.max(150, maxY - minY + PAD_TOP + PAD_BOTTOM);
    const pct = goalProgress(g, projects, progress, tasks);

    builtIslands.push({
      meta: {
        id: gKey,
        title: g.title,
        subtitle: `${pct}%`,
        category: g.category,
        color: g.color,
        isStandalone: false,
        w: islandW,
        h: islandH,
        progress: pct,
        itemCount: localNodes.length,
      },
      localNodes,
    });
  }

  // Build Team & People island if any kept roots belong to TEAM_ISLAND_ID
  const teamRoots: DraftNode[] = [];
  for (const key of keptKeys) {
    const n = draftMap.get(key)!;
    if (n.islandId === TEAM_ISLAND_ID && (!n.parentKey || !keptKeys.has(n.parentKey))) {
      teamRoots.push(n);
    }
  }
  if (teamRoots.length > 0) {
    teamRoots.sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || a.label.localeCompare(b.label));
    const localNodes: MindMapNode[] = [];
    let yCursor = 0;
    for (const r of teamRoots) {
      const h = subtreeHeight(r, collapsed);
      placeTreeSubtree(r, 0, yCursor + h / 2, 'right', localNodes);
      yCursor += h + V_GAP;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of localNodes) {
      minX = Math.min(minX, n.x - n.w / 2);
      maxX = Math.max(maxX, n.x + n.w / 2);
      minY = Math.min(minY, n.y - n.h / 2);
      maxY = Math.max(maxY, n.y + n.h / 2);
    }
    const shiftX = -minX + PAD_X;
    const shiftY = -minY + PAD_TOP;
    for (const n of localNodes) { n.x += shiftX; n.y += shiftY; }
    builtIslands.push({
      meta: {
        id: TEAM_ISLAND_ID,
        title: 'Team & People',
        subtitle: `${localNodes.length} item${localNodes.length === 1 ? '' : 's'}`,
        category: 'TEAM',
        color: '#0ea5e9',
        isStandalone: false,
        w: Math.max(290, maxX - minX + PAD_X * 2),
        h: Math.max(150, maxY - minY + PAD_TOP + PAD_BOTTOM),
        itemCount: localNodes.length,
      },
      localNodes,
    });
  }

  // Build Standalone / Unlinked island if any kept roots belong to STANDALONE_ISLAND_ID
  const standaloneRoots: DraftNode[] = [];
  for (const key of keptKeys) {
    const n = draftMap.get(key)!;
    if (n.islandId === STANDALONE_ISLAND_ID && (!n.parentKey || !keptKeys.has(n.parentKey))) {
      standaloneRoots.push(n);
    }
  }
  if (standaloneRoots.length > 0) {
    standaloneRoots.sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || a.label.localeCompare(b.label));
    const localNodes: MindMapNode[] = [];
    // Arrange standalone roots in up to 2 columns if there are many leaf items
    const hasBranchy = standaloneRoots.some((r) => r.children.length > 0);
    if (hasBranchy || standaloneRoots.length <= 3) {
      let yCursor = 0;
      for (const r of standaloneRoots) {
        const h = subtreeHeight(r, collapsed);
        placeTreeSubtree(r, 0, yCursor + h / 2, 'right', localNodes);
        yCursor += h + V_GAP;
      }
    } else {
      const cols = 2;
      const colY = [0, 0];
      const colW = 224;
      standaloneRoots.forEach((r, idx) => {
        const c = idx % cols;
        placeTreeSubtree(r, c * colW, colY[c] + r.h / 2, 'right', localNodes);
        colY[c] += r.h + V_GAP;
      });
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of localNodes) {
      minX = Math.min(minX, n.x - n.w / 2);
      maxX = Math.max(maxX, n.x + n.w / 2);
      minY = Math.min(minY, n.y - n.h / 2);
      maxY = Math.max(maxY, n.y + n.h / 2);
    }
    const shiftX = -minX + PAD_X;
    const shiftY = -minY + PAD_TOP;
    for (const n of localNodes) {
      n.x += shiftX;
      n.y += shiftY;
    }
    builtIslands.push({
      meta: {
        id: STANDALONE_ISLAND_ID,
        title: 'Standalone & Unlinked',
        subtitle: `${localNodes.length} item${localNodes.length === 1 ? '' : 's'}`,
        category: 'WORKSPACE',
        color: '#64748b',
        isStandalone: true,
        w: Math.max(290, maxX - minX + PAD_X * 2),
        h: Math.max(150, maxY - minY + PAD_TOP + PAD_BOTTOM),
        itemCount: localNodes.length,
      },
      localNodes,
    });
  }

  // Pack islands into a zero-overlap Miro masonry grid
  const numCols = builtIslands.length <= 1 ? 1 : builtIslands.length <= 4 ? 2 : 3;
  const colBuckets: BuiltIsland[][] = Array.from({ length: numCols }, () => []);
  const colHeights = new Array<number>(numCols).fill(0);

  for (const isl of builtIslands) {
    let bestCol = 0;
    for (let c = 1; c < numCols; c++) {
      if (colHeights[c] < colHeights[bestCol]) bestCol = c;
    }
    colBuckets[bestCol].push(isl);
    colHeights[bestCol] += isl.meta.h + ISLAND_GAP_Y;
  }

  const colWidths = colBuckets.map((bucket) => bucket.reduce((m, isl) => Math.max(m, isl.meta.w), 0));
  const islands: MindMapIsland[] = [];
  const placedNodes: MindMapNode[] = [];
  const placedKeys = new Set<string>();

  let xOffset = CANVAS_MARGIN;
  let maxCanvasH = CANVAS_MARGIN * 2;
  for (let c = 0; c < numCols; c++) {
    let yOffset = CANVAS_MARGIN;
    for (const isl of colBuckets[c]) {
      const ix = xOffset + (colWidths[c] - isl.meta.w) / 2;
      const iy = yOffset;
      islands.push({ ...isl.meta, x: ix, y: iy });
      for (const n of isl.localNodes) {
        n.x += ix;
        n.y += iy;
        placedNodes.push(n);
        placedKeys.add(n.key);
      }
      yOffset += isl.meta.h + ISLAND_GAP_Y;
    }
    maxCanvasH = Math.max(maxCanvasH, yOffset - ISLAND_GAP_Y + CANVAS_MARGIN);
    xOffset += colWidths[c] + ISLAND_GAP_X;
  }

  const canvasW = Math.max(960, xOffset - ISLAND_GAP_X + CANVAS_MARGIN);
  const canvasH = Math.max(640, maxCanvasH);

  // Keep only edges whose endpoints are currently placed (visible & not collapsed)
  const visibleEdges = allEdges.filter((e) => placedKeys.has(e.from) && placedKeys.has(e.to));

  // Suppress unused variable lint if taskById is only for future extension
  void taskById;

  return {
    islands,
    nodes: placedNodes,
    edges: visibleEdges,
    canvasW,
    canvasH,
  };
}
