"use client";
import { useState } from "react";
import { supa } from "@/lib/browser";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await supa().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(error.message === "Invalid login credentials" ? "Correo o contraseña incorrectos." : error.message);
    else window.location.href = "/";
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div className="hero">
          <div className="brand"><i>▶</i> Shorts AI Studio</div>
          <p className="sub">Panel privado</p>
        </div>
        <label className="f"><span>Correo</span>
          <input className="in" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="f"><span>Contraseña</span>
          <input className="in" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {err && <p className="err">{err}</p>}
        <button className="btn red block" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}
