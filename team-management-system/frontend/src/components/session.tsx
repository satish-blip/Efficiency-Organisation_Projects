"use client";

import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Employee, Me, Project, Team } from "@/lib/types";

interface Session {
  me: Me | null;
  loading: boolean;
  isAdmin: boolean;
  isManager: boolean; // manager OR admin
  refresh: () => Promise<void>;
}

const Ctx = createContext<Session>({ me: null, loading: true, isAdmin: false, isManager: false, refresh: async () => {} });
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = async () => {
    try { setMe(await api<Me>("/auth/me")); } catch { setMe(null); } finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);
  const role = me?.user.role;
  return (
    <Ctx.Provider value={{ me, loading, isAdmin: role === "admin", isManager: role === "admin" || role === "manager", refresh }}>
      {children}
    </Ctx.Provider>
  );
}

// Small shared cache for dropdown lookups (people, teams, projects).
let cache: { employees?: Promise<Employee[]>; teams?: Promise<Team[]>; projects?: Promise<Project[]> } = {};
export function invalidateLookups() { cache = {}; }

export function useLookups() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => {
    cache.employees ??= api<Employee[]>("/employees");
    cache.teams ??= api<Team[]>("/teams");
    cache.projects ??= api<Project[]>("/projects");
    cache.employees.then(setEmployees).catch(() => {});
    cache.teams.then(setTeams).catch(() => {});
    cache.projects.then(setProjects).catch(() => {});
  }, []);
  return { employees, teams, projects };
}
