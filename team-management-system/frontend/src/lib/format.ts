export const LABELS: Record<string, string> = {
  not_started: "Not Started", in_progress: "In Progress", on_hold: "On Hold", completed: "Completed",
  blocked: "Blocked", waiting: "Waiting", low: "Low", medium: "Medium", high: "High", critical: "Critical",
  manager: "Manager Feedback", project: "Project Feedback", peer: "Peer Feedback", development: "Development Notes",
  coaching: "Coaching Notes", one_on_one: "1-on-1", project_review: "Project Review", team_meeting: "Team Meeting",
  none: "None", open: "Open", done: "Done", pending: "Pending", missed: "Missed", dotted: "Dotted line",
  functional: "Functional", primary: "Primary", overloaded: "Overloaded", balanced: "Balanced", available: "Available",
  green: "On track", amber: "At risk", red: "Off track", admin: "Admin", employee: "Employee",
};

export const label = (v: string | null | undefined) => (v ? LABELS[v] ?? v.replace(/_/g, " ") : "");

export function fmtDate(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!d) return "—";
  const dt = new Date(d.length === 10 ? d + "T00:00:00" : d);
  return isNaN(dt.getTime()) ? d : dt.toLocaleDateString(undefined, opts);
}

export function fmtDateTime(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function daysFromToday(d: string | null | undefined): number | null {
  if (!d) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(d + "T00:00:00").getTime() - t.getTime()) / 86400000);
}

export function relDue(d: string | null | undefined): string {
  const n = daysFromToday(d);
  if (n === null) return "No due date";
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n < 0) return `${-n}d overdue`;
  return `Due in ${n}d`;
}

export const today = () => new Date().toISOString().slice(0, 10);

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

export const STATUS_TONE: Record<string, "neutral" | "accent" | "ok" | "warn" | "bad"> = {
  not_started: "neutral", in_progress: "accent", on_hold: "warn", completed: "ok", blocked: "bad", waiting: "warn",
  low: "neutral", medium: "accent", high: "warn", critical: "bad", green: "ok", amber: "warn", red: "bad",
  overloaded: "bad", balanced: "accent", available: "ok", open: "warn", done: "ok", none: "neutral", pending: "neutral",
  missed: "bad",
};
