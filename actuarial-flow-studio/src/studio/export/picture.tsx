/** SVG and PNG: the whole flowchart as drawn on screen, in fixed colours. */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { CardArt, EdgeArt, EdgeLabel, FrameArt, NodeArt, PortDots } from '../Art';
import { nodesInside, portsOf } from '../graph';
import { PRINT } from '../looks';
import { nodeLayout, portPoint } from '../measure';
import { scene, sceneBounds } from '../scene';
import { measureFonts, setMeasureFonts } from '../text';
import type { FlowContent } from '../types';

export interface PictureOptions {
  dark?: boolean;
  /** No background behind the drawing. */
  clear?: boolean;
}

export function svg(flow: FlowContent, { dark = false, clear = false }: PictureOptions = {}): { text: string; w: number; h: number } {
  const s = PRINT[dark ? 'dark' : 'light'];
  const before = measureFonts();
  // Wrapped with the font the file will use, which is not always the one on screen.
  setMeasureFonts(s.font, s.mono);
  const holder = document.createElement('div');
  const root = createRoot(holder);
  try {
    // A fresh object, so nothing measured in the other font is reused.
    const f = { ...flow };
    const sc = scene(f);
    const b = sceneBounds(sc, f) ?? { x: 0, y: 0, w: 400, h: 200 };
    const pad = 32;
    const [w, h] = [Math.ceil(b.w + pad * 2), Math.ceil(b.h + pad * 2)];
    flushSync(() =>
      root.render(
        <svg xmlns="http://www.w3.org/2000/svg" width={w} height={h} viewBox={`${Math.floor(b.x - pad)} ${Math.floor(b.y - pad)} ${w} ${h}`}>
          <title>{flow.meta.name}</title>
          {!clear && <rect x={Math.floor(b.x - pad)} y={Math.floor(b.y - pad)} width={w} height={h} style={{ fill: s.background }} />}
          {sc.frames.map((g) => <g key={g.id} transform={`translate(${g.x} ${g.y})`}><FrameArt g={g} s={s} /></g>)}
          {sc.edges.map((e) => <EdgeArt key={e.edge.id} e={e} s={s} moving={false} />)}
          {sc.cards.map((g) => <g key={g.id} transform={`translate(${g.x} ${g.y})`}><CardArt g={g} count={nodesInside(f, g.id).length} s={s} /></g>)}
          {sc.nodes.map((n) => {
            const ports = portsOf(f, n.id);
            return (
              <g key={n.id} transform={`translate(${n.x} ${n.y})`}>
                <NodeArt n={n} l={nodeLayout(f, n)} ports={ports} people={f.people} s={s} />
                <PortDots n={n} ports={ports} at={ports.map((p) => portPoint(f, p))} s={s} />
              </g>
            );
          })}
          {sc.edges.map((e) => <EdgeLabel key={e.edge.id} e={e} s={s} />)}
        </svg>,
      ),
    );
    return { text: `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(holder.firstElementChild!)}\n`, w, h };
  } finally {
    setMeasureFonts(before.family, before.mono);
    root.unmount();
  }
}

/** Browsers refuse canvases past this many pixels, so a huge flowchart is drawn a little less sharp. */
const MAX_PIXELS = 60_000_000;
const MAX_SIDE = 16_000;

export async function png(flow: FlowContent, options: PictureOptions = {}, scale = 3): Promise<Blob> {
  const { text, w, h } = svg(flow, options);
  const k = Math.min(scale, Math.sqrt(MAX_PIXELS / (w * h)), MAX_SIDE / w, MAX_SIDE / h);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the picture');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('This browser cannot draw the picture'))), 'image/png'));
}
