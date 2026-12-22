import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  Check,
  Download,
  FolderOpen,
  HelpCircle,
  Layers,
  Moon,
  Palette,
  Pencil,
  Redo2,
  Sun,
  Undo2,
} from 'lucide-react';
import { useFlowStore } from '@/store/useFlowStore';
import { DESIGN_STORAGE_KEY, DESIGN_THEMES } from '@/lib/designThemes';
import { AdvancedOptions, MinimalisticModeToggle } from '@/lib/minimalMode';

interface TopBarProps {
  onOpenTemplates: () => void;
  onOpenExport: () => void;
  onOpenHelp: () => void;
  onQuickExcelExport: () => void;
}

export function TopBar({ onOpenTemplates, onOpenExport, onOpenHelp, onQuickExcelExport }: TopBarProps) {
  const meta = useFlowStore((s) => s.meta);
  const updateDiagramMeta = useFlowStore((s) => s.updateDiagramMeta);
  const runAutoLayout = useFlowStore((s) => s.runAutoLayout);
  const setAllSubflowsCollapsed = useFlowStore((s) => s.setAllSubflowsCollapsed);
  const hasCollapsedSubflows = useFlowStore((s) =>
    s.nodes.some((n) => n.data.kind === 'subflow' && n.data.collapsed),
  );
  const hasAnySubflows = useFlowStore((s) => s.nodes.some((n) => n.data.kind === 'subflow'));

  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [design, setDesign] = useState(() => localStorage.getItem(DESIGN_STORAGE_KEY) || 'classic');
  const [themeOpen, setThemeOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(meta.name);
  const themePopRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftName(meta.name);
  }, [meta.name]);

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  const commitName = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== meta.name) {
      updateDiagramMeta({ name: trimmed });
    } else {
      setDraftName(meta.name);
    }
    setEditingName(false);
  };

  const temporal = useFlowStore.temporal.getState();

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (themePopRef.current && !themePopRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    if (themeOpen) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [themeOpen]);

  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('afs:theme', next ? 'dark' : 'light');
    } catch {
      // ignore
    }
  };

  const applyDesign = (id: string) => {
    setDesign(id);
    if (id === 'classic') {
      document.documentElement.removeAttribute('data-design');
      try {
        localStorage.removeItem(DESIGN_STORAGE_KEY);
      } catch {
        // ignore
      }
    } else {
      document.documentElement.setAttribute('data-design', id);
      try {
        localStorage.setItem(DESIGN_STORAGE_KEY, id);
      } catch {
        // ignore
      }
      const chosen = DESIGN_THEMES.find((t) => t.id === id);
      if (chosen?.fonts) {
        const linkId = 'eo-design-fonts';
        let link = document.getElementById(linkId) as HTMLLinkElement | null;
        if (!link) {
          link = document.createElement('link');
          link.id = linkId;
          link.rel = 'stylesheet';
          document.head.appendChild(link);
        }
        link.href = `https://fonts.googleapis.com/css2?${chosen.fonts}&display=swap`;
      }
    }
    setThemeOpen(false);
  };

  return (
    <header className="relative z-30 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3">
      {/* Left: Brand & Diagram Switcher */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-extrabold text-primary-foreground">
          AF
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenTemplates}
              className="rounded-md p-1 text-primary hover:bg-muted"
              title="Open Diagrams & P&C Templates"
              aria-label="Open Diagrams & P&C Templates"
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            </button>
            {editingName ? (
              <div className="flex items-center gap-1">
                <input
                  ref={nameInputRef}
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitName();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setDraftName(meta.name);
                      setEditingName(false);
                    }
                  }}
                  aria-label="Flowchart name"
                  className="w-52 rounded-md border border-primary bg-background px-2 py-0.5 text-sm font-bold text-foreground outline-none"
                />
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitName();
                  }}
                  className="rounded-md bg-primary p-1 text-primary-foreground hover:opacity-90"
                  title="Save name"
                  aria-label="Save name"
                >
                  <Check className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={onOpenTemplates}
                  onDoubleClick={(e) => {
                    e.preventDefault();
                    setEditingName(true);
                  }}
                  className="max-w-[210px] truncate rounded-md px-1 py-0.5 text-left text-sm font-bold text-foreground hover:bg-muted"
                  title="Click to switch diagrams · Double-click or click pencil to rename"
                >
                  {meta.name}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="Rename flowchart"
                  aria-label="Rename flowchart"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
          <p className="afs-subtitle truncate px-1.5 text-[10.5px] text-muted-foreground">
            Actuarial Flow Studio · P&amp;C Pricing, Reserving &amp; Capital
          </p>
        </div>
      </div>

      {/* Center/Right: Actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
          <button
            type="button"
            onClick={() => temporal.undo()}
            className="rounded-md p-1.5 text-foreground hover:bg-muted"
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => temporal.redo()}
            className="rounded-md p-1.5 text-foreground hover:bg-muted"
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <AdvancedOptions label="Layout & View" className="afs-toolbar-adv">
          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => void runAutoLayout('RIGHT')}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                title="Auto-layout Left to Right (ELK)"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Layout LR</span>
              </button>
              <button
                type="button"
                onClick={() => void runAutoLayout('DOWN')}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                title="Auto-layout Top to Bottom (ELK)"
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">TB</span>
              </button>
            </div>

            {hasAnySubflows && (
              <button
                type="button"
                onClick={() => setAllSubflowsCollapsed(!hasCollapsedSubflows)}
                className="flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                title="Expand or collapse all subflows"
              >
                <Layers className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{hasCollapsedSubflows ? 'Expand All' : 'Collapse All'}</span>
              </button>
            )}
          </div>
        </AdvancedOptions>

        {/* Primary Export Excel button + Export Options */}
        <div className="flex shrink-0 items-center overflow-hidden rounded-lg bg-primary text-primary-foreground shadow-xs">
          <button
            type="button"
            onClick={onQuickExcelExport}
            className="flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs font-semibold hover:opacity-90"
            title="Export native editable Excel (.xlsx) with Flowchart & Logic Table"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            className="border-l border-primary-foreground/25 px-2 py-1.5 text-xs font-semibold hover:opacity-90"
            title="More export options (Excel settings, SVG, PNG, JSON)"
            aria-label="Export options"
          >
            ▾
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
          title="Help & Quick-Start Guide (?)"
          aria-label="Help & Quick-Start Guide"
        >
          <HelpCircle className="h-3.5 w-3.5 text-primary" />
          <span className="hidden md:inline">Help</span>
        </button>

        {/* Theme & Minimalistic Mode */}
        <div className="relative" ref={themePopRef}>
          <button
            type="button"
            onClick={() => setThemeOpen((o) => !o)}
            className="rounded-lg border border-border bg-background p-1.5 text-foreground hover:bg-muted"
            title="Design themes"
            aria-label="Design themes"
          >
            <Palette className="h-4 w-4" />
          </button>
          {themeOpen && (
            <div className="eo-pop right-2 top-12">
              <div className="eo-pop-h">
                <span>Design Themes</span>
                <span>Shared across tools</span>
              </div>
              <div className="eo-cards">
                {DESIGN_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyDesign(t.id)}
                    className={`eo-card ${design === t.id ? 'on' : ''}`}
                  >
                    <div className="eo-sw">
                      {t.swatches.map((sw, idx) => (
                        <i key={idx} style={{ background: sw }} />
                      ))}
                    </div>
                    <b>{t.name}</b>
                    <small>{t.tagline}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleDark}
          className="rounded-lg border border-border bg-background p-1.5 text-foreground hover:bg-muted"
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle dark mode"
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <MinimalisticModeToggle />
      </div>
    </header>
  );
}
