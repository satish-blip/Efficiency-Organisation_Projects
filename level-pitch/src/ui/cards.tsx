/** The Cards page: build a picture of one to four careers, or start from a ready-made four. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { FMT_NAMES, type Fmt } from '../core/data.ts';
import { FAB, FOURS } from '../core/fours.ts';
import { D, counts, find, formatsOf, openCard, set, useStore, type Kind } from './store.ts';
import { H, W, fileName, model, paint, playerColour, slides, subOf, titleOf, type Show, type Spec } from './card.ts';
import { Info, Name, Next, Panel, Picker, Seg } from './kit.tsx';
import { artOf, drawn } from './art.ts';
import { METRIC, describe, digits, int, num, surname } from './words.ts';

const blobOf = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => { try { c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/png'); } catch (e) { no(e as Error); } });
async function big(spec: Spec): Promise<Blob> { const c = document.createElement('canvas'); await paint(c, spec, 2); return blobOf(c); }

/** The picture itself, with the buttons that take it away and the same figures as a table. */
export function Picture({ spec, more }: { spec: Spec; more?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), [said, setSaid] = useState(''), [busy, setBusy] = useState(false);
  const key = JSON.stringify([spec.ids, spec.fmts, spec.show, spec.cfg, spec.dark]), now = useRef(key); now.current = key;
  useEffect(() => { const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); o.disconnect(); } }, { rootMargin: '500px' }); o.observe(box.current!); return () => o.disconnect(); }, []);
  useEffect(() => { setSaid(''); if (!near) return; const c = ref.current!; delete c.dataset.done; const id = setTimeout(() => { void paint(c, spec, 1, () => now.current === key).then((ok) => { if (ok) c.dataset.done = '1'; }); }, 30); return () => clearTimeout(id); }, [key, near]);
  const m = near ? model(spec) : null, title = titleOf(spec.ids, spec.show);
  const file = async (s = spec) => new File([await big(s)], fileName(s), { type: 'image/png' }), set3 = near ? slides(spec) : [];
  const drop = (f: File) => { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); };
  const act = (f: () => Promise<string>) => () => { setBusy(true); setSaid(''); f().then(setSaid, (e: Error) => { if (e.name !== 'AbortError') setSaid(e.name === 'SecurityError' ? 'This browser will not hand the picture over from a file on disk. Use the online page or the one-file version.' : 'That did not work here. Try “Save image”.'); }).finally(() => setBusy(false)); };
  const save = act(async () => { drop(await file()); return 'Saved. It is 2160 by 2700 pixels, the tall shape most feeds use.'; });
  const saveSet = act(async () => {
    const all: File[] = []; for (const s of set3) all.push(await file(s));
    if (matchMedia('(pointer: coarse)').matches && 'canShare' in navigator && navigator.canShare({ files: all })) { await navigator.share({ files: all, title: `${title} | Level Pitch` }); return ''; }
    for (const f of all) { drop(f); await new Promise((ok) => setTimeout(ok, 350)); }
    return `Saved ${all.length} pictures, one for each format, numbered in order.`;
  });
  const copy = act(async () => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': big(spec) })]); return 'Copied. Paste it into a post or a chat.'; });
  const share = act(async () => { await navigator.share({ files: [await file()], title: `${title} | Level Pitch` }); return ''; });
  const link = act(async () => { await navigator.clipboard.writeText(location.href); return 'Link copied. It opens this same card.'; });
  const canShare = 'canShare' in navigator && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] });
  return (
    <div class="picture" ref={box}>
      <canvas ref={ref} width={W} height={H} role="img" aria-label={`Card: ${title}. ${m ? subOf(spec, m) : ''}. The figures are in the table below it.`} />
      <div class="take">
        <button type="button" class="solid" disabled={busy} onClick={save}>Save image</button>
        {set3.length > 1 && <button type="button" class="ghost" disabled={busy} onClick={saveSet}>Save as {set3.length} slides</button>}
        {'ClipboardItem' in globalThis && <button type="button" class="ghost" disabled={busy} onClick={copy}>Copy image</button>}
        {canShare && <button type="button" class="ghost" disabled={busy} onClick={share}>Share</button>}
        {more ? <button type="button" class="ghost" onClick={more}>Add players or formats</button> : <button type="button" class="ghost" disabled={busy} onClick={link}>Copy link</button>}
        <p role="status">{busy ? 'Drawing the full-size picture' : said}</p>
      </div>
      {m && <details class="astext"><summary>The figures as text</summary><div class="scrolls"><table class="yrs"><thead><tr><th scope="col">Player</th><th scope="col">Record</th><th scope="col">Statistic</th><th scope="col">As played</th><th scope="col">On level</th><th scope="col">From par, on level</th></tr></thead>
        <tbody>{m.rows.flatMap((r) => r.cells.flatMap((c) => { const what = `${c.head} ${r.kind === 'bat' ? 'batting' : 'bowling'}`; return [...(c.vol ? [<tr><th scope="row">{D.players[c.pid].name}</th><td>{what}</td><td>Matches, {r.kind === 'bat' ? 'runs' : 'wickets'}</td><td>{int(c.c!.raw.matches)}, {c.vol}</td><td /><td /></tr>] : [<tr><th scope="row">{D.players[c.pid].name}</th><td>{what}</td><td>{c.note}</td><td /><td /><td /></tr>]), ...c.figs.map((f) => <tr><th scope="row">{D.players[c.pid].name}</th><td>{what}</td><td>{METRIC[r.kind][f.m]}</td><td>{f.ok ? num(f.raw, digits(r.kind, f.m)) : 'not recorded'}</td><td>{f.ok ? num(f.lev, digits(r.kind, f.m)) : ''}</td><td>{f.ok ? `${f.u >= 0 ? '+' : '−'}${int(Math.abs(100 * f.u))}%${f.lead ? ', ahead' : ''}` : ''}</td></tr>)]; }))}</tbody></table></div></details>}
    </div>
  );
}
/** The last panel of every comparison. */
export function EndCard({ ids, show, k }: { ids: number[]; show: Show; k: string }) {
  const { cfg } = useStore(), [day, setDay] = useState(false);
  return <Panel k={k} title="Take it with you" tools={<Look day={day} onPick={setDay} />} guide="One picture with both players, drawn from the same figures as the page above. Large figures are adjusted to the level year. Figures in brackets are the actual career.">
    <Picture spec={{ ids, fmts: [cfg.fmt], show, cfg, dark: !day }} more={() => { openCard(ids, show); }} />
  </Panel>;
}
const Look = ({ day, onPick }: { day: boolean; onPick: (d: boolean) => void }) => <Seg small label="Colours of the card" value={day} options={[[false, 'Night'], [true, 'Day']] as const} onPick={onPick} />;

const Faces = ({ ids }: { ids: number[] }) => <span class="faces" aria-hidden="true">{ids.map((i) => { const s = artOf(i); return s ? <img src={s} alt="" width="54" height="54" loading="lazy" decoding="async" /> : <i>{surname(i)[0]}</i>; })}</span>;
function Ready({ names, show, label, on }: { names: string[]; show: Kind; label: string; on: boolean }) {
  const ids = names.map((n) => find(n).id);
  return <button type="button" class={`four${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { openCard(ids, show); scrollTo({ top: 0 }); }}><Faces ids={ids} /><b>{label}</b><span>{ids.map(surname).join(', ')}</span></button>;
}
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

export function Cards() {
  const s = useStore(), { card, fmts, show, day, cfg } = s, off = describe(cfg), kinds: Kind[] = show === 'both' ? ['bat', 'bowl'] : [show];
  const put = (ids: number[]) => set({ card: ids, fmts: fmts.some((f) => ids.some((p) => kinds.some((k) => counts(p, k)[f]))) ? fmts : formatsOf(ids, show) });
  const played = (f: Fmt) => card.some((p) => kinds.some((k) => counts(p, k)[f] > 0)), flip = (f: Fmt) => { const n = fmts.includes(f) ? fmts.filter((x) => x !== f) : [...fmts, f].sort(); if (n.length) set({ fmts: n }); };
  const use = fmts.filter(played), ideas = [...new Set([s.a, s.b, ...FAB.map((n) => find(n).id)])].filter((x) => !card.includes(x)).slice(0, 3);
  const spec: Spec = { ids: card, fmts: use.length ? use : fmts, show, cfg: { ...cfg, sameLength: false }, dark: !day }, none = !use.length;
  const missing = fmts.filter((f) => !played(f)).map((f) => FMT_NAMES[f]);
  return (
    <main class="page cards" id="main">
      <div class="lead"><p class="k">Cards</p><h1>Up to four careers, <em>one picture</em></h1><p>Choose the players, the formats, and bat, ball or both. Save the picture or copy it straight into a post.</p></div>
      <Next>Add or change players, then press “Save image”.</Next>
      <div class="maker">
        <div class="make">
          <section class="squad" aria-label="Players on the card">
            <h2>Players <small>{card.length} of 4</small></h2>
            <ul>{card.map((p, i) => <li style={`--c:${playerColour(s.mode === 'dark', i)}`}><Faces ids={[p]} /><span><Name id={p}>{D.players[p].name}</Name><small>{D.teams[D.players[p].team]}</small></span>
              {card.length > 1 && <button type="button" class="x" aria-label={`Remove ${D.players[p].name}`} onClick={() => put(card.filter((x) => x !== p))}>×</button>}</li>)}</ul>
            {card.length < 4 && <div class="adds"><Picker side="a" id={card[0]} add onPick={(x) => { if (!card.includes(x)) put([...card, x]); }} />{ideas.map((x) => <button type="button" class="ghost" onClick={() => put([...card, x])}>+ {surname(x)}</button>)}</div>}
          </section>
          <section><h2>Formats</h2><div class="seg multi" role="group" aria-label="Formats on the card">{([0, 1, 2] as Fmt[]).map((f) => <button type="button" aria-pressed={fmts.includes(f)} onClick={() => flip(f)}>{FMT_NAMES[f]}</button>)}</div>
            {missing.length > 0 && !none && <p class="parnote">Nobody here {show === 'bowl' ? 'bowled' : 'batted'} in {missing.join(' or ')}, so the card leaves {missing.length > 1 ? 'them' : 'it'} out.</p>}</section>
          <section><h2>Show</h2><Seg label="What the card shows" value={show} options={[['bat', 'Batting'], ['bowl', 'Bowling'], ['both', 'Both']] as const} onPick={(x) => set({ show: x })} /></section>
          <section><h2>Colours</h2><Seg label="Colours of the card" value={day} options={[[false, 'Night'], [true, 'Day']] as const} onPick={(x) => set({ day: x })} /></section>
          <section class="opts"><button type="button" class="ghost" onClick={() => set({ drawer: true })}>Assumptions{off.length ? <em>{off.length} changed</em> : <em>defaults</em>}</button>
            {card.length === 2 && show !== 'both' && <button type="button" class="ghost" onClick={() => set({ view: 'compare', kind: show, a: card[0], b: card[1], metric: 'avg', cfg: { ...cfg, fmt: use[0] ?? cfg.fmt } }, 'push')}>Full comparison</button>}</section>
        </div>
        {none ? <p class="quiet">None of them {show === 'bowl' ? 'bowled' : 'batted'} in the formats you picked. Choose another format.</p> : <Picture spec={spec} />}
      </div>
      <section class="gallery" aria-label="Ready-made cards">
        <div class="lead"><p class="k">Ready made</p><h2>A four for every decade</h2>
          <p>One rule picks them all. For each decade, the four batters who made the most Test runs above par, and the four bowlers who saved the most runs below it, with every year brought to 2026. For the 2010s it returns the Fab Four. The cards then show whole careers. <Info title="How the fours were chosen">Runs above par is runs made, less the runs an average top-seven batter would have made for the same dismissals. Runs saved is what an average bowler would have given away for the same wickets, less what this one did. Both reward doing it well and doing it often. The 1870s are left out because they had only three Tests.</Info></p></div>
        <div class="fours"><Ready names={FAB} show="bat" label="The Fab Four" on={show !== 'bowl' && same(card, FAB.map((n) => find(n).id))} /></div>
        {FOURS.map((f) => <div class="decade"><h3>{f.from}s</h3><div class="fours">{(['bat', 'bowl'] as const).map((k) => <Ready names={f[k]} show={k} label={k === 'bat' ? 'Batting' : 'Bowling'} on={show === k && same(card, f[k].map((n) => find(n).id))} />)}</div></div>)}
        <p class="parnote">{int(drawn)} players have a drawn portrait, made from a freely licensed photo on Wikimedia Commons. The rest carry their initials inside their own innings. Every photo and its author is <button type="button" class="link" onClick={() => { set({ view: 'method' }, 'push'); requestAnimationFrame(() => document.getElementById('pictures')?.scrollIntoView()); }}>listed on the Method page</button>.</p>
      </section>
    </main>
  );
}
