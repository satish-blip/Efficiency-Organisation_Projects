"use client";

import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ErrorBox } from "@/components/ui";

function LoginForm() {
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [microsoft, setMicrosoft] = useState(false);
  useEffect(() => { api<{ microsoft_enabled: boolean }>("/auth/config").then((c) => setMicrosoft(c.microsoft_enabled)).catch(() => {}); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api("/auth/login", { method: "POST", json: { username, password } });
      const next = params.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="panel w-full max-w-sm p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-2 text-lg font-semibold"><span className="grid h-8 w-8 place-items-center rounded-md bg-indigo-600 text-white">T</span>Team OS</div>
        <form onSubmit={submit} className="space-y-3">
          <label className="block"><span className="label">Username</span>
            <input className="input" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} required /></label>
          <label className="block"><span className="label">Password</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <ErrorBox error={error} />
          <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        {microsoft && (
          <>
            <div className="muted my-4 text-center text-xs">or</div>
            <a href="/api/auth/microsoft/login" className="btn w-full justify-center">
              <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden><rect width="10" height="10" fill="#f25022" /><rect x="11" width="10" height="10" fill="#7fba00" /><rect y="11" width="10" height="10" fill="#00a4ef" /><rect x="11" y="11" width="10" height="10" fill="#ffb900" /></svg>
              Sign in with Microsoft
            </a>
          </>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
