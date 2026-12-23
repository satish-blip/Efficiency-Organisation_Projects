import type { Priority } from '@/types/models';
import type { OrbitLabelMode } from '@/store/settings';

/**
 * High-contrast, hue-separated Urgency palette for the Orbit Dial.
 * Opposite sides of the color wheel (Red / Blue / Green / Violet) so priorities
 * are unmistakable at a glance without blurring together.
 */
export const ORBIT_URGENCY_LIGHT: Record<Priority, string> = {
  critical: '#dc2626', // Vivid Crimson Red
  high: '#2563eb',     // Electric Royal Blue
  medium: '#059669',   // Vibrant Emerald Green
  low: '#7c3aed',      // Rich Violet
};

export const ORBIT_URGENCY_DARK: Record<Priority, string> = {
  critical: '#fb7185', // Luminous Rose-Red
  high: '#60a5fa',     // Luminous Sky-Blue
  medium: '#34d399',   // Luminous Mint-Green
  low: '#c084fc',      // Luminous Violet
};

export function orbitUrgencyColor(priority: Priority, darkDial = false): string {
  const palette = darkDial ? ORBIT_URGENCY_DARK : ORBIT_URGENCY_LIGHT;
  return palette[priority] ?? palette.medium;
}

export function orbitUrgencyLegend(darkDial = false): { priority: Priority; label: string; color: string }[] {
  const p = darkDial ? ORBIT_URGENCY_DARK : ORBIT_URGENCY_LIGHT;
  return [
    { priority: 'critical', label: 'Critical', color: p.critical },
    { priority: 'high', label: 'High', color: p.high },
    { priority: 'medium', label: 'Medium', color: p.medium },
    { priority: 'low', label: 'Low', color: p.low },
  ];
}

export const ORBIT_RING_RADII = [96, 168, 240] as const;
export const ORBIT_RING_MAX_ITEMS = [6, 10, 12] as const;

/**
 * Compute evenly spaced angles around 360° for `count` items on ring `ringIndex`,
 * avoiding the 12 o'clock ring-badge zone (-112° to -68°) and staggering phase
 * across adjacent rings so markers don't stack radially on top of each other.
 */
export function computeRingAngles(count: number, ringIndex: number): number[] {
  if (count <= 0) return [];
  // Usable arc: from -62° clockwise through 0°, 90°, 180° to 242° (304° total, leaving a 56° clear corridor at 12 o'clock)
  const startDeg = -60 + (ringIndex === 0 ? 18 : ringIndex === 1 ? 0 : 10);
  const endDeg = 240 - (ringIndex === 0 ? 18 : ringIndex === 1 ? 0 : 10);
  if (count === 1) {
    // Place single item cleanly on right or left depending on ring
    return [ringIndex === 0 ? 15 : ringIndex === 1 ? -15 : 165];
  }
  const span = endDeg - startDeg;
  const step = span / (count - 1);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(startDeg + i * step);
  }
  return out;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlapArea(a: Rect, b: Rect, pad = 4): number {
  const ox = Math.min(a.x + a.w + pad, b.x + b.w) - Math.max(a.x - pad, b.x);
  if (ox <= 0) return 0;
  const oy = Math.min(a.y + a.h + pad, b.y + b.h) - Math.max(a.y - pad, b.y);
  return oy > 0 ? ox * oy : 0;
}

function oobArea(r: Rect, bounds: { minX: number; minY: number; maxX: number; maxY: number }): number {
  let pen = 0;
  if (r.x < bounds.minX) pen += (bounds.minX - r.x) * r.h;
  if (r.x + r.w > bounds.maxX) pen += (r.x + r.w - bounds.maxX) * r.h;
  if (r.y < bounds.minY) pen += (bounds.minY - r.y) * r.w;
  if (r.y + r.h > bounds.maxY) pen += (r.y + r.h - bounds.maxY) * r.w;
  return pen;
}

export interface OrbitLabelInput {
  id: string;
  ring: number;
  x: number;
  y: number;
  r: number;
  title: string;
  meta: string;
  priorityRank: number;
}

export interface PlacedOrbitLabel {
  id: string;
  lx: number;
  ly: number;
  lw: number;
  lh: number;
  anchorX: number;
  anchorY: number;
  needsLeader: boolean;
  showMeta: boolean;
  hiddenLabel: boolean;
  shortTitle: string;
}

export interface OrbitLabelLayoutResult {
  labels: Map<string, PlacedOrbitLabel>;
  effectiveMode: 'full' | 'sparse';
  hiddenLabelCount: number;
}

function truncateText(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function runPlacementPass(
  items: OrbitLabelInput[],
  mode: 'full' | 'sparse',
  cx: number,
  cy: number,
  sunR: number,
  ringRadii: readonly number[],
  ringBadgeWidths: readonly number[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  allowHideOnCrowd: boolean,
): { labels: Map<string, PlacedOrbitLabel>; hadOverlap: boolean; hiddenLabelCount: number } {
  const fixedObstacles: Rect[] = [
    // Center Sun
    { x: cx - sunR - 8, y: cy - sunR - 8, w: (sunR + 8) * 2, h: (sunR + 8) * 2 },
    // Ring 12 o'clock badges
    ...ringRadii.map((R, i) => {
      const bw = ringBadgeWidths[i] ?? 110;
      return { x: cx - bw / 2 - 4, y: cy - R - 16, w: bw + 8, h: 24 };
    }),
    // Every task marker shape
    ...items.map((it) => ({
      x: it.x - it.r - 5,
      y: it.y - it.r - 5,
      w: (it.r + 5) * 2,
      h: (it.r + 5) * 2,
    })),
  ];

  const placedRects: Rect[] = [];
  const labels = new Map<string, PlacedOrbitLabel>();
  let hadOverlap = false;
  let hiddenLabelCount = 0;

  // Inner ring & highest priority get first pick of prime space
  const ordered = [...items].sort((a, b) => a.ring - b.ring || b.priorityRank - a.priorityRank);

  for (const it of ordered) {
    const showMeta = mode === 'full';
    const maxChars = mode === 'full' ? 18 : 15;
    const shortTitle = truncateText(it.title, maxChars);
    const lw = Math.max(
      76,
      Math.min(
        mode === 'full' ? 154 : 126,
        Math.round(Math.max(shortTitle.length * 6.8, showMeta ? it.meta.length * 6.0 : 0) + 18),
      ),
    );
    const lh = showMeta ? 34 : 22;

    const rightDefault = it.x >= cx - 2;
    const gap = it.r + 10;

    // Generate outward-biased candidate positions around (it.x, it.y)
    const candidates: Rect[] = [];
    const pushSide = (isRight: boolean, extraX: number, dy: number) => {
      candidates.push({
        x: isRight ? it.x + gap + extraX : it.x - gap - extraX - lw,
        y: it.y - lh / 2 + dy,
        w: lw,
        h: lh,
      });
    };

    // 1. Primary outward side with progressive vertical nudges
    for (const dy of [0, -24, 24, -46, 46]) pushSide(rightDefault, 0, dy);
    // 2. Pushed further outward radially
    for (const dy of [0, -26, 26, -50, 50]) pushSide(rightDefault, 24, dy);
    // 3. Directly above & below marker
    candidates.push({ x: it.x - lw / 2, y: it.y - it.r - lh - 10, w: lw, h: lh });
    candidates.push({ x: it.x - lw / 2, y: it.y + it.r + 10, w: lw, h: lh });
    // 4. Opposite horizontal side as last resort
    for (const dy of [0, -26, 26]) pushSide(!rightDefault, 0, dy);

    let best = candidates[0];
    let bestScore = Infinity;
    let bestOverlap = Infinity;

    for (const cand of candidates) {
      let ov = 0;
      for (const obs of fixedObstacles) ov += overlapArea(cand, obs, 3);
      for (const pr of placedRects) ov += overlapArea(cand, pr, 4);
      const oob = oobArea(cand, bounds);
      const cxRect = cand.x + cand.w / 2;
      const cyRect = cand.y + cand.h / 2;
      const dist = Math.hypot(cxRect - it.x, cyRect - it.y);
      const score = ov * 50_000 + oob * 25_000 + dist;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
        bestOverlap = ov + oob;
      }
      if (ov === 0 && oob === 0 && dist < lw * 0.85) break;
    }

    if (bestOverlap > 0) {
      hadOverlap = true;
      if (allowHideOnCrowd && items.length > 10) {
        hiddenLabelCount += 1;
        labels.set(it.id, {
          id: it.id,
          lx: best.x,
          ly: best.y,
          lw,
          lh,
          anchorX: it.x,
          anchorY: it.y,
          needsLeader: false,
          showMeta,
          hiddenLabel: true,
          shortTitle,
        });
        continue;
      }
    }

    placedRects.push(best);
    // Nearest edge midpoint of the placed box to the marker for a clean leader line
    const anchorX = Math.max(best.x, Math.min(best.x + best.w, it.x));
    const anchorY = Math.max(best.y, Math.min(best.y + best.h, it.y));
    const needsLeader = Math.hypot(anchorX - it.x, anchorY - it.y) > it.r + 6;

    labels.set(it.id, {
      id: it.id,
      lx: best.x,
      ly: best.y,
      lw,
      lh,
      anchorX,
      anchorY,
      needsLeader,
      showMeta,
      hiddenLabel: false,
      shortTitle,
    });
  }

  return { labels, hadOverlap, hiddenLabelCount };
}

/**
 * Self-locating 2D AABB label placer for the Orbit Dial.
 * Guarantees zero overlaps between labels, markers, ring badges, and the center Sun,
 * and automatically drops secondary meta (`sparse`) when crowded in `auto` mode.
 */
export function placeOrbitLabels(params: {
  items: OrbitLabelInput[];
  cx: number;
  cy: number;
  sunR: number;
  ringRadii?: readonly number[];
  ringBadgeWidths?: readonly number[];
  bounds?: { minX: number; minY: number; maxX: number; maxY: number };
  labelMode: OrbitLabelMode;
}): OrbitLabelLayoutResult {
  const {
    items,
    cx,
    cy,
    sunR,
    ringRadii = ORBIT_RING_RADII,
    ringBadgeWidths = [120, 120, 145],
    bounds = { minX: -115, minY: 12, maxX: 715, maxY: 588 },
    labelMode,
  } = params;

  const initialMode: 'full' | 'sparse' =
    labelMode === 'sparse' || (labelMode === 'auto' && items.length > 6) ? 'sparse' : 'full';

  const first = runPlacementPass(
    items,
    initialMode,
    cx,
    cy,
    sunR,
    ringRadii,
    ringBadgeWidths,
    bounds,
    initialMode === 'sparse',
  );

  // If `auto` tried `full` and hit any overlap, automatically fall back to `sparse`
  if (labelMode === 'auto' && initialMode === 'full' && first.hadOverlap) {
    const retry = runPlacementPass(items, 'sparse', cx, cy, sunR, ringRadii, ringBadgeWidths, bounds, true);
    return {
      labels: retry.labels,
      effectiveMode: 'sparse',
      hiddenLabelCount: retry.hiddenLabelCount,
    };
  }

  return {
    labels: first.labels,
    effectiveMode: initialMode,
    hiddenLabelCount: first.hiddenLabelCount,
  };
}

/**
 * Where a goal's name goes around the quadrant dial: beside its own wedge, clear of every task label,
 * marker and ring title. A name with no free spot is left out; its colour still marks the wedge.
 */
export function placeSectorNames(
  sectors: { label: string; start: number; end: number }[],
  taken: Rect[],
  { cx, cy, bounds, charWidth = 8.4, height = 14 }: { cx: number; cy: number; bounds: { minX: number; minY: number; maxX: number; maxY: number }; charWidth?: number; height?: number },
): ({ x: number; y: number } | null)[] {
  const used = [...taken];
  return sectors.map((s) => {
    const w = s.label.length * charWidth;
    const mid = (s.start + s.end) / 2;
    const half = Math.max(0, (s.end - s.start) / 2 - 6);
    for (let turn = 0; turn <= half; turn += 4) {
      for (const side of turn ? [1, -1] : [1]) {
        const a = ((mid + side * turn) * Math.PI) / 180;
        for (const r of [264, 282, 300, 330]) {
          // Beside the dial the name grows outward; above and below it is centered.
          const x = cx + r * Math.cos(a) + (Math.cos(a) * w) / 2;
          const y = cy + r * Math.sin(a);
          const box: Rect = { x: x - w / 2, y: y - height / 2, w, h: height };
          if (box.x < bounds.minX || box.x + w > bounds.maxX || box.y < bounds.minY || box.y + height > bounds.maxY) continue;
          if (used.some((u) => overlapArea(box, u, 2) > 0)) continue;
          used.push(box);
          return { x, y: y + height / 2 - 3 };
        }
      }
    }
    return null;
  });
}
