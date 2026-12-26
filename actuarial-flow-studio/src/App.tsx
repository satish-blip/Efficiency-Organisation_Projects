/** Flow Studio on its own: the shared flowchart editor, with this browser as its storage. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Moon, Palette, Sun } from 'lucide-react';
import { FlowApp, type Host } from '@/studio';
import { Btn, Menu } from '@/studio/ui';
import { DESIGN_STORAGE_KEY, DESIGN_THEMES } from '@/lib/designThemes';
import { MinimalisticModeToggle, useMinimalisticMode } from '@/lib/minimalMode';
import { repo, useFlows } from '@/lib/library';

function download(name: string, content: string | Blob, mime: string): void {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type: mime }) : content);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* the choice holds for this page */
  }
};
const readChoice = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** The design themes shared by all tools in this repository, light or dark, and Minimalistic Mode. */
function Look() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [design, setDesign] = useState(() => readChoice(DESIGN_STORAGE_KEY) ?? 'classic');
  useEffect(() => {
    const root = document.documentElement;
    if (design === 'classic') root.removeAttribute('data-design');
    else root.setAttribute('data-design', design);
    const fonts = DESIGN_THEMES.find((t) => t.id === design)?.fonts;
    if (fonts && !document.querySelector(`link[href="${fonts}"]`)) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: fonts }));
  }, [design]);
  const flip = () => {
    document.documentElement.classList.toggle('dark', !dark);
    store('afs:theme', dark ? 'light' : 'dark');
    setDark(!dark);
  };
  return (
    <>
      <Btn icon={dark ? Sun : Moon} label={dark ? 'Light mode' : 'Dark mode'} onClick={flip} />
      <Menu align="right" trigger={(p) => <Btn icon={Palette} label="Look" {...p} />}>
        {() => (
          <div className="look-menu">
            <MinimalisticModeToggle />
            <div className="eo-cards">
              {DESIGN_THEMES.map((t) => (
                <button key={t.id} type="button" className={`eo-card${design === t.id ? ' on' : ''}`} aria-pressed={design === t.id} onClick={() => { setDesign(t.id); store(DESIGN_STORAGE_KEY, t.id === 'classic' ? null : t.id); }}>
                  <span className="eo-sw">{t.swatches.map((c) => <i key={c} style={{ background: c }} />)}</span>
                  <b>{t.name}</b>
                  <small>{t.tagline}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </Menu>
    </>
  );
}

interface Toast {
  text: string;
  tone: 'default' | 'error';
  action?: { label: string; run: () => void };
}

const idInAddress = () => {
  try {
    return decodeURIComponent(/^#\/([^/?]+)/.exec(location.hash)?.[1] ?? '') || null;
  } catch {
    return null;
  }
};
const ME = 'flow-studio:me';
const NO_TEAM: Host['team'] = [];

export default function App() {
  const flows = useFlows();
  const [openId, setOpenId] = useState(idInAddress);
  const [, , toggleMinimal] = useMinimalisticMode();
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    const go = () => setOpenId(idInAddress());
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 8000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);
  // Changes save themselves; Ctrl/⌘ S must not offer to save the web page.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // The switch in the Look menu listens for Alt+M itself while that menu is open.
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyM' && !document.querySelector('.eo-mm-toggle')) {
        e.preventDefault();
        toggleMinimal();
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 's') e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [toggleMinimal]);
  const open = useCallback((id: string | null) => {
    location.hash = id ? `/${encodeURIComponent(id)}` : '/';
    setOpenId(id);
  }, []);
  const name = flows?.find((f) => f.meta.id === openId)?.meta.name;
  useEffect(() => {
    document.title = name ? `${name} · Flow Studio` : 'Flow Studio';
  }, [name]);
  const host = useMemo<Host>(() => ({ save: download, team: NO_TEAM, teamLabel: '', me: readChoice(ME) ?? '', setMe: (n) => store(ME, n || null), notify: (text, tone = 'default', action) => setToast({ text, tone, action }) }), []);
  return (
    <>
      <FlowApp flows={flows} repo={repo} host={host} openId={openId} onOpen={open} extra={<Look />} />
      {toast && (
        <div className="toast" role="status" data-tone={toast.tone}>
          <span>{toast.text}</span>
          {toast.action && <button type="button" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
        </div>
      )}
    </>
  );
}
