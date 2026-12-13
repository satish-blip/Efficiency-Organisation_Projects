'use client';
/**
 * Minimalistic Mode for React tools (Orbit, Team OS full-stack).
 * Copied into each app by shared/minimal-mode/build.mjs; edit the source in shared/minimal-mode/react/.
 * Styling comes from the shared .eo-* classes in each app's minimal-mode CSS, so this file has no Tailwind classes.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

export const MINIMAL_STORAGE_KEY = 'eo-minimal';
export const DRAFT_PREFIX = 'eo-draft:';
export const DRAFT_MAX_BYTES = 50000;
const ATTR = 'data-minimalistic-mode';
const EVENT = 'eo-minimal';

/** Inline <head> script: applies the saved mode (or ?minimal=1 / ?minimal=0) before first paint. */
export const MINIMAL_HEAD_SCRIPT =
  "try{var m=/[?&]minimal=(1|0|true|false|on|off)\\b/.exec(location.search),v=m?/^(1|true|on)$/.test(m[1]):localStorage.getItem('eo-minimal')==='1';" +
  "if(m){if(v)localStorage.setItem('eo-minimal','1');else localStorage.removeItem('eo-minimal')}" +
  "if(v)document.documentElement.setAttribute('data-minimalistic-mode','true')}catch(e){}";

export function readMinimal(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute(ATTR) === 'true') return true;
  try {
    return localStorage.getItem(MINIMAL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMinimal(on: boolean): void {
  try {
    if (on) localStorage.setItem(MINIMAL_STORAGE_KEY, '1');
    else localStorage.removeItem(MINIMAL_STORAGE_KEY);
  } catch {
    /* storage blocked: the mode still applies for this page */
  }
  if (on) document.documentElement.setAttribute(ATTR, 'true');
  else document.documentElement.removeAttribute(ATTR);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: on }));
}

/** [isOn, set, toggle]. Stays in step across components, tabs and the other tools. */
export function useMinimalisticMode(): [boolean, (on: boolean) => void, () => void] {
  const [on, setOn] = useState<boolean>(() => (typeof window === 'undefined' ? false : readMinimal()));
  useEffect(() => {
    const sync = () => setOn(readMinimal());
    const onStorage = (e: StorageEvent) => {
      if (e.key !== MINIMAL_STORAGE_KEY) return;
      const v = e.newValue === '1';
      if (v) document.documentElement.setAttribute(ATTR, 'true');
      else document.documentElement.removeAttribute(ATTR);
      sync();
    };
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const set = useCallback((v: boolean) => setMinimal(v), []);
  const toggle = useCallback(() => setMinimal(!readMinimal()), []);
  return [on, set, toggle];
}

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !/^(button|checkbox|radio|submit|reset)$/i.test((el as HTMLInputElement).type);
}

/** The header toggle: labelled, aria-pressed, On / Off, and Alt+M (ignored while typing in a field). */
export function MinimalisticModeToggle({ className = '' }: { className?: string }) {
  const [on, , toggle] = useMinimalisticMode();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyM' && !isTyping(e.target)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
  return (
    <button
      type="button"
      className={`eo-mm-toggle ${className}`}
      aria-pressed={on}
      aria-label="Minimalistic Mode"
      title="Minimalistic Mode: fewer distractions (Alt+M)"
      onClick={toggle}
    >
      <span className="eo-mm-l">Minimalistic Mode</span>
      <span className="eo-mm-s">{on ? 'On' : 'Off'}</span>
    </button>
  );
}

/**
 * Secondary controls. Mode off: children render in place, unchanged. Mode on: collapsed behind one button
 * (Escape closes), with an optional summary of non-default settings.
 */
export function AdvancedOptions({
  children,
  label = 'Advanced options',
  summary,
  block = false,
  className = '',
}: {
  children: ReactNode;
  label?: string;
  summary?: string;
  block?: boolean;
  className?: string;
}) {
  const [minimal] = useMinimalisticMode();
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [minimal]);
  if (!minimal) return <>{children}</>;
  return (
    <div
      className={`eo-adv${block ? ' eo-adv-block' : ''}${className ? ` ${className}` : ''}`}
      data-open={open}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          btn.current?.focus();
        }
      }}
    >
      <button ref={btn} type="button" className="eo-adv-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span className="eo-adv-ch" aria-hidden="true">
          ▸
        </span>
        {label}
        {summary ? <span className="eo-adv-sum">{summary}</span> : null}
      </button>
      <div className="eo-adv-body" id={id}>
        {children}
      </div>
    </div>
  );
}

const SECRET = /pass(word)?|secret|token|api[-_ ]?key|^key$|credential/i;

/** Removes sensitive and excluded keys (top level) before a draft is stored. */
export function safeDraft<T extends Record<string, unknown>>(state: T, excludeKeys: string[] = []): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(state)) {
    if (SECRET.test(k) || excludeKeys.includes(k)) continue;
    if (typeof File !== 'undefined' && (v instanceof File || v instanceof Blob)) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export type AutosaveStatus = 'idle' | 'saved' | 'too-big' | 'error';

/**
 * Debounced local draft for a tool's inputs. Only while `enabled`. Never stores secret-named keys,
 * files, or anything over maxBytes. Returns the draft found on mount (once) so the caller can restore it.
 * `save: false` pauses writing (for example while the form is still empty) without dropping the draft.
 */
export function useToolAutosave<T extends Record<string, unknown>>(
  toolKey: string,
  state: T,
  { enabled, save = true, excludeKeys = [], maxBytes = DRAFT_MAX_BYTES }: { enabled: boolean; save?: boolean; excludeKeys?: string[]; maxBytes?: number },
): { restored: Partial<T> | null; status: AutosaveStatus; clear: () => void } {
  const key = DRAFT_PREFIX + toolKey;
  const [restored] = useState<Partial<T> | null>(() => {
    if (!enabled) return null;
    try {
      const raw = localStorage.getItem(key);
      const v = raw ? (JSON.parse(raw) as unknown) : null;
      return v && typeof v === 'object' ? (v as Partial<T>) : null;
    } catch {
      return null;
    }
  });
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const excl = excludeKeys.join('|');
  const json = enabled && save ? JSON.stringify(safeDraft(state, excl ? excl.split('|') : [])) : '';
  const first = useRef(true);
  useEffect(() => {
    if (!enabled || !save) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      if (json.length > maxBytes) return setStatus('too-big');
      try {
        localStorage.setItem(key, json);
        setStatus('saved');
      } catch {
        setStatus('error');
      }
    }, 600);
    return () => clearTimeout(t);
  }, [enabled, save, json, key, maxBytes]);
  useEffect(() => {
    if (status !== 'saved') return;
    const t = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(t);
  }, [status]);
  const clear = useCallback(() => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    setStatus('idle');
  }, [key]);
  return { restored, status, clear };
}

/** Calm, text-only save status for useToolAutosave. */
export function SavedIndicator({ status }: { status: AutosaveStatus }) {
  const text =
    status === 'saved' ? 'Saved' : status === 'too-big' ? 'Too large to keep as a draft' : status === 'error' ? 'Could not save the draft in this browser' : '';
  return (
    <span className="eo-mm-saved" role="status" aria-live="polite">
      {text}
    </span>
  );
}
