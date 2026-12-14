"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Button, Input, Label, Panel } from "@/components/ui";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  async function signIn() {
    if (!url || !anon) return;
    const { error } = await createBrowserClient(url, anon).auth.signInWithPassword({ email, password });
    if (error) setErr(error.message);
    else window.location.href = "/";
  }
  return (
    <div className="grid min-h-screen place-items-center">
      <Panel className="w-[380px] space-y-4 p-6">
        <h1 className="text-[20px] font-semibold">Sign in</h1>
        {!url ? <p className="text-[13px] text-ink-2">Accounts are not configured. The app runs in demo mode as a local admin.</p> : (
          <>
            <div><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><Label>Password</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && signIn()} /></div>
            {err && <p className="text-[13px] text-st-failed">{err}</p>}
            <Button variant="primary" className="w-full" onClick={signIn}>Sign in</Button>
            <p className="text-[12px] text-ink-3">Accounts are created by an admin in Supabase Auth.</p>
          </>
        )}
      </Panel>
    </div>
  );
}
