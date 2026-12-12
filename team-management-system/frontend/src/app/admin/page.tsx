"use client";

import { Plus } from "lucide-react";
import { FormEvent, useState } from "react";
import { useLookups, useSession } from "@/components/session";
import { EmployeeSelect } from "@/components/tasks";
import { Badge, Card, ErrorBox, Field, Loading, Modal, PageHeader, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fmtDateTime, label } from "@/lib/format";
import type { Role, User } from "@/lib/types";

function UserForm({ user, onClose, onSaved }: { user?: User; onClose: () => void; onSaved: () => void }) {
  const { employees } = useLookups();
  const toast = useToast();
  const [f, setF] = useState({ username: user?.username ?? "", display_name: user?.display_name ?? "", role: user?.role ?? "employee" as Role,
    employee_id: user?.employee_id ?? null as number | null, password: "", is_active: user?.is_active ?? true });
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: Record<string, unknown> = { display_name: f.display_name || null, role: f.role, employee_id: f.employee_id };
    if (f.password) body.password = f.password;
    try {
      if (user) await api(`/users/${user.id}`, { method: "PATCH", json: { ...body, is_active: f.is_active } });
      else await api("/users", { method: "POST", json: { ...body, username: f.username } });
      toast("User saved"); onSaved(); onClose();
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <Modal open onClose={onClose} title={user ? `Edit ${user.username}` : "New user"}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Username (or Microsoft sign-in email)" className="col-span-2"><input className="input" required disabled={!!user} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label="Display name"><input className="input" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></Field>
        <Field label="Role"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{(["admin", "manager", "employee"] as Role[]).map((r) => <option key={r} value={r}>{label(r)}</option>)}</select></Field>
        <Field label="Linked person" className="col-span-2"><EmployeeSelect value={f.employee_id} onChange={(v) => setF({ ...f, employee_id: v })} employees={employees} placeholder="— Not linked —" /></Field>
        <Field label={user ? "New password (leave blank to keep)" : "Password (blank = Microsoft sign-in only)"} className="col-span-2">
          <input type="password" className="input" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {user && <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Account active</label>}
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}

export default function AdminPage() {
  const { isAdmin } = useSession();
  const { employees } = useLookups();
  const { data, error, reload } = useApi<User[]>(isAdmin ? "/users" : null);
  const [edit, setEdit] = useState<User | null | "new">(null);
  if (!isAdmin) return <ErrorBox error="Admins only." />;
  const names = new Map(employees.map((e) => [e.id, e.name]));
  return (
    <>
      <PageHeader title="Admin" subtitle="User accounts and roles. Admin: full access · Manager: their team · Employee: own profile and work."
        actions={<button className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} /> New user</button>} />
      <ErrorBox error={error} />
      <Card pad={false} title="Users">
        {!data ? <Loading /> : (
          <table className="table"><thead><tr><th>Username</th><th>Name</th><th>Role</th><th>Linked person</th><th>Sign-in</th><th>Last login</th><th></th></tr></thead><tbody>
            {data.map((u) => <tr key={u.id}><td className="font-medium">{u.username}</td><td>{u.display_name}</td><td><Badge tone={u.role === "admin" ? "bad" : u.role === "manager" ? "accent" : "neutral"}>{label(u.role)}</Badge></td>
              <td>{u.employee_id ? names.get(u.employee_id) : <span className="muted">—</span>}</td><td className="text-xs">{u.microsoft_linked ? "Microsoft" : "Local"}{!u.is_active && <Badge tone="bad">disabled</Badge>}</td>
              <td className="muted">{fmtDateTime(u.last_login_at)}</td><td className="text-right"><button className="btn text-xs" onClick={() => setEdit(u)}>Edit</button></td></tr>)}
          </tbody></table>)}
      </Card>
      {edit && <UserForm user={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}
