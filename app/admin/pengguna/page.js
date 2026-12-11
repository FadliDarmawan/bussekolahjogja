import { redirect } from "next/navigation";
import { sql } from "../../../lib/db.js";
import { currentUser } from "../../../lib/auth.js";
import { isSuper } from "../../../lib/perm.js";
import { saveAdminUser, setAdminActive } from "../actions.js";
import { Flash } from "../ui.js";

export const dynamic = "force-dynamic";

export default async function Pengguna({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  if (!isSuper(user)) redirect("/admin");
  const [users, regions] = await Promise.all([
    sql`select u.username, u.name, u.role, u.active, r.name as region from admin_users u left join regions r on r.id = u.region_id order by u.role, u.username`,
    sql`select id, name from regions order by id`,
  ]);
  return (
    <>
      <h2>Pengguna</h2>
      <p className="lead">Buat akun admin dengan username dan kata sandi. Mengisi kata sandi untuk username yang sudah ada = reset kata sandi. Admin kabupaten hanya dapat mengubah kabupatennya.</p>
      <Flash sp={searchParams} />
      <form action={saveAdminUser} className="card"><h3>Tambah / ubah pengguna</h3>
        <div className="row">
          <div><label>Username</label><input type="text" name="username" required pattern="[a-z0-9._\-]{3,32}" autoComplete="off" /></div>
          <div><label>Kata sandi (min. 8)</label><input type="text" name="password" autoComplete="new-password" minLength={8} /></div>
          <div><label>Nama (opsional)</label><input type="text" name="name" /></div>
          <div><label>Peran</label><select name="role" defaultValue="admin"><option value="admin">Admin kabupaten</option><option value="superadmin">Superadmin</option></select></div>
          <div><label>Kabupaten (untuk admin)</label><select name="region" defaultValue={regions[0]?.id}>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        </div>
        <div className="actions"><button type="submit">Simpan</button></div>
      </form>
      <div className="card"><table><thead><tr><th>Username</th><th>Peran</th><th>Status</th><th></th></tr></thead><tbody>
        {users.map((u) => (
          <tr key={u.username}><td>{u.username}{u.name && <div className="hint">{u.name}</div>}</td>
            <td>{u.role === "superadmin" ? "Superadmin" : `Admin ${u.region}`}</td>
            <td><span className={`pill ${u.active ? "on" : "off"}`}>{u.active ? "aktif" : "nonaktif"}</span></td>
            <td><form action={setAdminActive}><input type="hidden" name="username" value={u.username} /><input type="hidden" name="active" value={u.active ? "0" : "1"} />
              <button className="danger" disabled={u.username === user.username}>{u.active ? "Nonaktifkan" : "Aktifkan"}</button></form></td></tr>))}
      </tbody></table></div>
    </>
  );
}
