import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { getState, useStore } from './store.ts';

type Kids = { children?: ComponentChildren };

export function Info({ title, children }: Kids & { title: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span class="info" ref={box}>
      <button type="button" class="info-btn" aria-expanded={open} aria-controls={id} aria-label={`How to read: ${title}`} onClick={() => setOpen(!open)}>ⓘ</button>
      {open && <span class="info-pop" id={id} role="note"><b>How to read this</b>{children}</span>}
    </span>
  );
}

export interface TableData { head: string[]; rows: (string | number)[][] }
export function DataTable({ head, rows, caption }: TableData & { caption?: string }) {
  return (
    <div class="scroll" tabIndex={0} role="region" aria-label={caption ?? 'Data table'}>
      <table class="data">
        <thead><tr>{head.map((h) => <th scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr>{r.map((x, i) => (i ? <td>{x}</td> : <th scope="row">{x}</th>))}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** A numbered figure with a reading guide and a table twin. */
export function Exhibit({ n, title, guide, table, note, children }: Kids & { n: number | string; title: string; guide: ComponentChildren; table?: TableData; note?: ComponentChildren }) {
  const [asTable, setTable] = useState(false);
  return (
    <figure class="exhibit">
      <figcaption>
        <span class="ex-n">Exhibit {n}</span>
        <span class="ex-tools">
          {table && <button type="button" class="link" aria-pressed={asTable} onClick={() => setTable(!asTable)}>{asTable ? 'Chart' : 'Table'}</button>}
          <Info title={title}>{guide}</Info>
        </span>
        <h3>{title}</h3>
      </figcaption>
      {asTable && table ? <DataTable {...table} caption={title} /> : children}
      {note && <p class="ex-note">{note}</p>}
    </figure>
  );
}

/** Shown in full normally. In Minimalistic Mode it folds away until asked for. */
export function Advanced({ label = 'Advanced options', children }: Kids & { label?: string }) {
  const { minimal } = useStore();
  const ref = useRef<HTMLDetailsElement>(null);
  if (!minimal) return <>{children}</>;
  return (
    <details class="advanced" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape' && ref.current?.open) { ref.current.open = false; ref.current.querySelector('summary')?.focus(); e.stopPropagation(); } }}>
      <summary>{label}</summary>
      <div>{children}</div>
    </details>
  );
}

export function Fold({ label, children, open }: Kids & { label: string; open?: boolean }) {
  return <details class="fold" open={open}><summary>{label}</summary><div>{children}</div></details>;
}

export function NextStep({ text, action, onGo }: { text: string; action?: string; onGo?: () => void }) {
  return (
    <aside class="next" aria-label="Your next step">
      <span class="eyebrow">Your next step</span>
      <p>{text}</p>
      {action && <button type="button" class="btn primary" onClick={onGo}>{action}</button>}
    </aside>
  );
}

export function Drawer({ title, onClose, children }: Kids & { title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    const back = document.activeElement as HTMLElement | null;
    d.showModal();
    return () => { d.close(); back?.focus?.(); };
  }, []);
  return (
    <dialog class="drawer" ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div class="drawer-in">
        <header><h2 id={id}>{title}</h2><button type="button" class="btn quiet" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </dialog>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (a: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => JSX.Element }) {
  const id = useId();
  const d = hint || error ? `${id}-d` : undefined;
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {children({ id, 'aria-describedby': d, ...(error ? { 'aria-invalid': true } : {}) })}
      {error ? <p class="err" id={d}>{error}</p> : hint && <p class="hint" id={d}>{hint}</p>}
    </div>
  );
}

export const parseNum = (s: string): number => {
  const t = s.trim().replace(/[$%×\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
};

/** Commits on blur or Enter. An entry that breaks the rule is explained and never silently changed. */
export function NumberField({ label, value, onCommit, check, hint, suffix }: { label: string; value: number; onCommit: (v: number) => void; check?: (v: number) => string | null; hint?: string; suffix?: string }) {
  const [text, setText] = useState(String(value));
  const [error, setError] = useState('');
  useEffect(() => { setText(String(value)); setError(''); }, [value]);
  const commit = () => {
    const v = parseNum(text);
    const e = Number.isNaN(v) ? 'Enter a number.' : (check?.(v) ?? '');
    setError(e);
    if (!e && v !== value) onCommit(v);
  };
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <span class="with-suffix">
          <input {...a} inputMode="decimal" autocomplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
          {suffix && <span aria-hidden="true">{suffix}</span>}
        </span>
      )}
    </Field>
  );
}

export function FileButton({ label, accept, onFile, className = 'btn' }: { label: string; accept: string; onFile: (f: File[]) => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" class={className} onClick={() => ref.current!.click()}>{label}</button>
      <input ref={ref} type="file" hidden multiple accept={accept} onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) onFile(f); }} />
    </>
  );
}

export const Metric = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div class="metric"><dt>{label}</dt><dd><b>{value}</b>{note && <span>{note}</span>}</dd></div>
);
export const Status = ({ s }: { s: 'PASS' | 'WARN' | 'FAIL' }) => (
  <span class={`status ${s.toLowerCase()}`}><span aria-hidden="true">{s === 'PASS' ? '✓' : s === 'WARN' ? '!' : '✕'}</span> {s}</span>
);
export const reduced = (): boolean => getState().minimal || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
