/** The few controls the editor is made of. They use the app's own colours, so they fit wherever the editor is shown. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check, X, type LucideIcon } from 'lucide-react';
import { isHex } from './looks';

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const keys = (k: string): string => k.replace('Mod', isMac ? '⌘' : 'Ctrl').replace('Shift', isMac ? '⇧' : 'Shift').replace(/\+/g, isMac ? '' : '+');

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon; label?: string; on?: boolean; kind?: 'plain' | 'line' | 'fill' | 'danger'; hint?: string; keyHint?: string; text?: ReactNode };

/** Sundial shows a button's keys while Command or Ctrl is held; it reads them from here, one modifier and a key. */
const shortKeys = (k: string) => (/^(Mod|Shift)\+[^+]+$/.test(k) ? k.replace('+', ' ').replace('Mod', 'mod').replace('Shift', 'shift') : undefined);

export function Btn({ icon: Icon, label, on, kind = 'plain', hint, keyHint, text, className = '', ...rest }: BtnProps) {
  const name = hint ?? label;
  return (
    <button type="button" className={`fs-btn fs-${kind} ${className}`} data-on={on || undefined} aria-pressed={on} aria-label={label} data-keys={keyHint && shortKeys(keyHint)} title={name && `${name}${keyHint ? `  ${keys(keyHint)}` : ''}`} {...rest}>
      {Icon && <Icon size={16} aria-hidden />}
      {text !== undefined && <span className="fs-btn-text">{text}</span>}
    </button>
  );
}

export function Menu({ trigger, children, align = 'left', wide }: { trigger: (p: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': true }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
  // Keep it on screen, also on a phone.
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el) return;
    el.style.translate = '';
    const r = el.getBoundingClientRect();
    const dx = r.right > innerWidth - 8 ? innerWidth - 8 - r.right : r.left < 8 ? 8 - r.left : 0;
    if (dx) el.style.translate = `${dx}px 0`;
    el.style.maxHeight = `${Math.max(160, innerHeight - r.top - 12)}px`;
  }, [open]);
  return (
    <div className="fs-menu" ref={box}>
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, 'aria-haspopup': true })}
      {open && <div ref={pop} className={`fs-pop fs-pop-${align}${wide ? ' fs-pop-wide' : ''}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function Item({ icon: Icon, children, hint, on, keyHint, danger, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon; hint?: string; on?: boolean; keyHint?: string; danger?: boolean }) {
  return (
    <button type="button" className={`fs-item${danger ? ' fs-item-danger' : ''}`} aria-pressed={on} {...rest}>
      {Icon ? <Icon size={15} aria-hidden /> : on !== undefined ? <span className="fs-tick">{on && <Check size={14} aria-hidden />}</span> : null}
      <span className="fs-item-main"><span>{children}</span>{hint && <small>{hint}</small>}</span>
      {keyHint && <kbd>{keys(keyHint)}</kbd>}
    </button>
  );
}

export function Field({ label, children, note }: { label: string; children: (id: string) => ReactNode; note?: ReactNode }) {
  const id = useId();
  return (
    <div className="fs-field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {note && <p className="fs-note">{note}</p>}
    </div>
  );
}

/** A text field that writes as you type. Grows with its text when `lines` is given. */
export function Text({ id, value, onText, lines, mono, placeholder, label, list }: { id?: string; value: string; onText: (v: string) => void; lines?: number; mono?: boolean; placeholder?: string; label?: string; list?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 260)}px`;
  }, [value]);
  const cls = `fs-input${mono ? ' fs-mono' : ''}`;
  return lines ? (
    <textarea ref={ref} id={id} className={cls} rows={lines} value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onText(e.target.value)} />
  ) : (
    <input id={id} className={cls} value={value} placeholder={placeholder} aria-label={label} list={list} onChange={(e) => onText(e.target.value)} />
  );
}

/** A field checked when it is left: `commit` answers with what is wrong, or nothing. */
export function Checked({ id, value, commit, mono, label, className = '' }: { id?: string; value: string; commit: (v: string) => string | void; mono?: boolean; label?: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const save = () => {
    if (draft === null || draft === value) return setDraft(null), setError('');
    const e = commit(draft.trim());
    setError(e ?? '');
    if (!e) setDraft(null);
  };
  return (
    <span className="fs-checked">
      <input
        id={id} className={`fs-input${mono ? ' fs-mono' : ''} ${className}`} aria-label={label} aria-invalid={!!error} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') {
            e.stopPropagation();
            setDraft(null);
            setError('');
          }
        }}
      />
      {error && <span role="alert" className="fs-error">{error}</span>}
    </span>
  );
}

export function Pick<V extends string>({ id, value, options, onPick, label }: { id?: string; value: V; options: readonly (readonly [V, string])[]; onPick: (v: V) => void; label?: string }) {
  return (
    <select id={id} className="fs-input" value={value} aria-label={label} onChange={(e) => onPick(e.target.value as V)}>
      {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select>
  );
}

export function Seg<V extends string>({ value, options, onPick, label }: { value: V | null; options: readonly (readonly [V, string])[]; onPick: (v: V) => void; label: string }) {
  return (
    <div className="fs-seg" role="group" aria-label={label}>
      {options.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{name}</button>)}
    </div>
  );
}

export function Toggle({ on, onToggle, children }: { on: boolean; onToggle: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="fs-toggle">
      <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** A colour: the system's picker and a hex code. */
export function Hex({ label, value, shown, onPick }: { label: string; value: string | undefined; shown: string; onPick: (v: string | undefined) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value ?? '';
  return (
    <div className="fs-hex">
      <span>{label}</span>
      <input type="color" aria-label={`${label} colour`} value={value ?? shown} onChange={(e) => onPick(e.target.value)} />
      <input
        className="fs-input fs-mono" aria-label={`${label} hex code`} placeholder="Auto" value={text} maxLength={7} aria-invalid={draft !== null && draft !== '' && !isHex(draft.startsWith('#') ? draft : `#${draft}`)}
        onChange={(e) => {
          const v = e.target.value.trim();
          setDraft(v);
          const hex = v.startsWith('#') ? v : `#${v}`;
          if (isHex(hex)) onPick(hex.toLowerCase());
          else if (!v) onPick(undefined);
        }}
        onBlur={() => setDraft(null)}
      />
      {value ? <Btn icon={X} label={`Clear ${label.toLowerCase()} colour`} onClick={() => onPick(undefined)} /> : <span className="fs-hex-gap" />}
    </div>
  );
}
