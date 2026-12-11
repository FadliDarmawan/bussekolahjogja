import { redirect } from "next/navigation";
import { currentUser } from "../../../lib/auth.js";
import { changeOwnPassword } from "../actions.js";
import { Flash } from "../ui.js";

export const dynamic = "force-dynamic";

export default async function Akun({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  return (
    <>
      <h2>Akun saya</h2>
      <p className="lead">Masuk sebagai <b>{user.username}</b>.</p>
      <Flash sp={searchParams} />
      <form action={changeOwnPassword} className="card" style={{ maxWidth: 420 }}>
        <h3>Ganti kata sandi</h3>
        <label htmlFor="c">Kata sandi saat ini</label><input id="c" type="password" name="current" autoComplete="current-password" required />
        <label htmlFor="n">Kata sandi baru (min. 8 karakter)</label><input id="n" type="password" name="next" autoComplete="new-password" minLength={8} required />
        <label htmlFor="k">Ulangi kata sandi baru</label><input id="k" type="password" name="confirm" autoComplete="new-password" required />
        <div className="actions"><button type="submit">Simpan</button></div>
      </form>
    </>
  );
}
