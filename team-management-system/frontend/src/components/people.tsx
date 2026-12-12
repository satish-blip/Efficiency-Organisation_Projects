"use client";

import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import type { Employee } from "@/lib/types";
import { invalidateLookups, useLookups } from "./session";
import { EmployeeSelect } from "./tasks";
import { ErrorBox, Field, Modal, useToast } from "./ui";

export function EmployeeForm({ employee, onClose, onSaved, selfOnly }: {
  employee?: Employee; onClose: () => void; onSaved: (e: Employee) => void; selfOnly?: boolean;
}) {
  const { employees, teams } = useLookups();
  const toast = useToast();
  const [f, setF] = useState({
    name: employee?.name ?? "", job_title: employee?.job_title ?? "", manager_id: employee?.manager_id ?? null,
    team_id: employee?.team_id ?? null, skills: (employee?.skills ?? []).join(", "),
    responsibilities: employee?.responsibilities ?? "", notes: employee?.notes ?? "",
  });
  const [newTeam, setNewTeam] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      let team_id = f.team_id;
      if (newTeam.trim()) team_id = (await api<{ id: number }>("/teams", { method: "POST", json: { name: newTeam.trim() } })).id;
      const skills = f.skills.split(",").map((s) => s.trim()).filter(Boolean);
      const body = selfOnly ? { skills, responsibilities: f.responsibilities || null }
        : { name: f.name, job_title: f.job_title || null, manager_id: f.manager_id, team_id, skills,
          responsibilities: f.responsibilities || null, notes: f.notes || null };
      const saved = employee
        ? await api<Employee>(`/employees/${employee.id}`, { method: "PATCH", json: body })
        : await api<Employee>("/employees", { method: "POST", json: body });
      invalidateLookups();
      toast(employee ? "Profile saved" : "Person added");
      onSaved(saved); onClose();
    } catch (err) { setError((err as Error).message); }
  };
  const others = employees.filter((x) => x.id !== employee?.id);
  return (
    <Modal open onClose={onClose} title={employee ? `Edit ${employee.name}` : "Add person"}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        {!selfOnly && <>
          <Field label="Name" className="col-span-2"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Job title" className="col-span-2"><input className="input" value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })} /></Field>
          <Field label="Manager"><EmployeeSelect value={f.manager_id} onChange={(v) => setF({ ...f, manager_id: v })} employees={others} placeholder="— Top of organisation —" /></Field>
          <Field label="Team">
            <select className="input" value={f.team_id ?? ""} onChange={(e) => setF({ ...f, team_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— None —</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <input className="input mt-1.5" placeholder="…or create a new team" value={newTeam} onChange={(e) => setNewTeam(e.target.value)} />
          </Field>
        </>}
        <Field label="Skills (comma separated)" className="col-span-2"><input className="input" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /></Field>
        <Field label="Areas of responsibility" className="col-span-2"><textarea className="input min-h-16" value={f.responsibilities} onChange={(e) => setF({ ...f, responsibilities: e.target.value })} /></Field>
        {!selfOnly && <Field label="Notes (visible to managers only)" className="col-span-2"><textarea className="input min-h-16" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>}
        <div className="col-span-2"><ErrorBox error={error} /></div>
        <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}
