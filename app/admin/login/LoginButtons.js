"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";

export default function LoginForm() {
  const [f, setF] = useState({ username: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr("");
    const res = await signIn("credentials", { ...f, redirect: false });
    setBusy(false);
    if (res?.ok && !res.error) { window.location.href = "/admin"; return; }
    setErr(res?.error === "TERKUNCI" ? "Terlalu banyak percobaan gagal. Coba lagi dalam 10 menit." : "Username atau kata sandi salah.");
  }

  return (
    <form onSubmit={submit} style={{ textAlign: "left" }}>
      {err && <div className="flash err" role="alert">{err}</div>}
      <label htmlFor="u">Username</label>
      <input id="u" type="text" autoComplete="username" autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required />
      <label htmlFor="p">Kata sandi</label>
      <input id="p" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
      <div className="actions"><button type="submit" disabled={busy} style={{ width: "100%" }}>{busy ? "Memeriksa…" : "Masuk"}</button></div>
    </form>
  );
}
