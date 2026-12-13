"use client";

import {
  FileSpreadsheet, FolderKanban, LayoutDashboard, ListChecks, LogOut, Menu, MessageSquare, Moon, Network,
  NotebookPen, Search, Shield, Sparkles, Sun, Trash2, Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { label } from "@/lib/format";
import { Avatar, Modal } from "./ui";
import { MinimalisticModeToggle } from "@/lib/minimalMode";
import { useSession } from "./session";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, key: "d" },
  { href: "/people", label: "People", icon: Users, key: "e" },
  { href: "/org", label: "Org chart", icon: Network, key: "o" },
  { href: "/projects", label: "Projects", icon: FolderKanban, key: "p" },
  { href: "/tasks", label: "Tasks", icon: ListChecks, key: "t" },
  { href: "/feedback", label: "Feedback", icon: MessageSquare, key: "f" },
  { href: "/meetings", label: "Meeting notes", icon: NotebookPen, key: "m" },
  { href: "/assistant", label: "AI assistant", icon: Sparkles, key: "a" },
];
const MANAGER_NAV = [
  { href: "/data", label: "Import / Export", icon: FileSpreadsheet, key: "i" },
  { href: "/recovery", label: "Recycle bin & history", icon: Trash2, key: "r" },
];
const ADMIN_NAV = [{ href: "/admin", label: "Admin", icon: Shield, key: "u" }];

export function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("tms-theme", next ? "dark" : "light");
    setDark(next);
  };
  return { dark, toggle };
}

interface SearchResult { type: string; id: number; title: string; subtitle: string | null; url: string }

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [sel, setSel] = useState(0);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(""); setResults([]); setTimeout(() => inputRef.current?.focus(), 10); } }, [open]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => {
      api<{ results: SearchResult[] }>(`/search?q=${encodeURIComponent(q)}&limit=8`).then((r) => { setResults(r.results); setSel(0); }).catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [q]);
  const pages = [...NAV, ...MANAGER_NAV, ...ADMIN_NAV].filter((n) => q && n.label.toLowerCase().includes(q.toLowerCase()))
    .map((n) => ({ type: "page", id: 0, title: n.label, subtitle: "Go to page", url: n.href }));
  const all = [...pages, ...results];
  const go = (r: SearchResult) => { onClose(); router.push(r.url); };
  return (
    <Modal open={open} onClose={onClose} title="Search">
      <input ref={inputRef} className="input text-base" placeholder="Search people, projects, tasks, feedback, notes…" value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, all.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === "Enter") {
            if (all[sel]) go(all[sel]);
            else if (q.trim()) { onClose(); router.push(`/search?q=${encodeURIComponent(q)}`); }
          }
        }} />
      <ul className="mt-3 max-h-96 overflow-y-auto">
        {all.map((r, i) => (
          <li key={`${r.type}-${r.id}-${r.url}`}>
            <button onMouseEnter={() => setSel(i)} onClick={() => go(r)}
              className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm ${i === sel ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}>
              <span className="muted w-16 shrink-0 text-xs uppercase">{r.type}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.title}</span>
                {r.subtitle && <span className="muted block truncate text-xs">{r.subtitle}</span>}</span>
            </button>
          </li>
        ))}
        {q.trim().length >= 2 && (
          <li><button className="muted w-full px-2 py-2 text-left text-sm hover:underline" onClick={() => { onClose(); router.push(`/search?q=${encodeURIComponent(q)}`); }}>
            See all results for “{q}” →</button></li>
        )}
      </ul>
      <p className="muted mt-3 text-xs">Tip: press <kbd>⌘K</kbd> or <kbd>/</kbd> anywhere. <kbd>g</kbd> then a letter jumps to a page (press <kbd>?</kbd> for the list).</p>
    </Modal>
  );
}

function ShortcutHelp({ open, onClose, items }: { open: boolean; onClose: () => void; items: typeof NAV }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts">
      <ul className="grid grid-cols-2 gap-2 text-sm">
        <li><kbd>⌘K</kbd> / <kbd>/</kbd> Search</li>
        <li><kbd>?</kbd> This help</li>
        <li><kbd>Shift D</kbd> Toggle dark mode</li>
        {items.map((n) => <li key={n.href}><kbd>g</kbd> <kbd>{n.key}</kbd> {n.label}</li>)}
      </ul>
    </Modal>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, loading, isManager, isAdmin } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const { dark, toggle } = useTheme();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const items = [...NAV, ...(isManager ? MANAGER_NAV : []), ...(isAdmin ? ADMIN_NAV : [])];
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    let gPressed = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); return; }
      if (typing) return;
      if (e.key === "/") { e.preventDefault(); setPalette(true); }
      else if (e.key === "?") setHelp(true);
      else if (e.key === "D" && e.shiftKey) toggle();
      else if (e.key === "g") gPressed = Date.now();
      else if (Date.now() - gPressed < 1000) {
        const n = itemsRef.current.find((i) => i.key === e.key);
        if (n) router.push(n.href);
        gPressed = 0;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, toggle]);

  useEffect(() => setMobileNav(false), [pathname]);

  if (pathname === "/login") return <>{children}</>;
  if (loading) return <div className="muted p-10 text-sm">Loading…</div>;
  if (!me) {
    if (typeof window !== "undefined") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    return null;
  }

  const logout = async () => { await api("/auth/logout", { method: "POST" }); window.location.href = "/login"; };
  const name = me.employee?.name ?? me.user.display_name ?? me.user.username;

  const nav = (
    <nav className="flex flex-col gap-0.5 px-2">
      {items.map((n) => {
        const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href}
            className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm ${active ? "bg-zinc-200/70 font-medium dark:bg-zinc-800" : "muted hover:bg-zinc-100 hover:text-current dark:hover:bg-zinc-800/60"}`}>
            <n.icon size={16} /> {n.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className={`hairline fixed inset-y-0 left-0 z-40 w-60 flex-col border-r bg-[var(--panel)] pb-3 ${mobileNav ? "flex" : "hidden"} lg:flex`}>
        <div className="px-4 py-4">
          <Link href="/" className="flex items-center gap-2 font-semibold"><span className="grid h-7 w-7 place-items-center rounded-md bg-indigo-600 text-sm text-white">T</span>Team OS</Link>
        </div>
        <button onClick={() => setPalette(true)} className="input muted mx-2 mb-3 flex w-auto items-center gap-2 text-left text-sm">
          <Search size={14} /> Search <kbd className="ml-auto text-xs">⌘K</kbd>
        </button>
        <div className="mx-2 mb-3"><MinimalisticModeToggle className="w-full justify-between" /></div>
        {nav}
        <div className="mt-auto px-2">
          <div className="hairline flex items-center gap-2 border-t px-2 pt-3">
            <Avatar name={name} size={28} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{name}</div>
              <div className="muted text-xs">{label(me.user.role)}</div>
            </div>
            <button onClick={toggle} className="muted rounded p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Toggle dark mode" title="Toggle dark mode (Shift+D)">
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button onClick={logout} className="muted rounded p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      {mobileNav && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMobileNav(false)} />}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="hairline sticky top-0 z-20 flex items-center gap-2 border-b bg-[var(--panel)] px-3 py-2 lg:hidden">
          <button onClick={() => setMobileNav(true)} className="rounded p-1.5" aria-label="Open menu"><Menu size={18} /></button>
          <span className="font-semibold">Team OS</span>
          <span className="ml-auto"><MinimalisticModeToggle /></span>
          <button onClick={() => setPalette(true)} className="rounded p-1.5" aria-label="Search"><Search size={18} /></button>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6">{children}</main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <ShortcutHelp open={help} onClose={() => setHelp(false)} items={items} />
    </div>
  );
}
