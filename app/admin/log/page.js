import { redirect } from "next/navigation";
import { sql } from "../../../lib/db.js";
import { currentUser } from "../../../lib/auth.js";
import { isSuper } from "../../../lib/perm.js";

export const dynamic = "force-dynamic";

export default async function Log() {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const rows = isSuper(user)
    ? await sql`select * from audit_log order by at desc limit 200`
    : await sql`select * from audit_log where actor = ${user.username} order by at desc limit 200`;
  return (
    <>
      <h2>Riwayat</h2>
      <p className="lead">{isSuper(user) ? "Semua perubahan oleh seluruh admin." : "Perubahan yang Anda lakukan."} 200 terakhir.</p>
      <div className="card"><table><thead><tr><th>Waktu (WIB)</th><th>Pengguna</th><th>Aksi</th><th>Rincian</th></tr></thead><tbody>
        {rows.map((l) => <tr key={l.id}><td>{new Date(l.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</td><td>{l.actor}</td><td>{l.action} {l.entity} {l.entity_id}</td>
          <td className="hint"><code>{l.detail ? JSON.stringify(l.detail).slice(0, 140) : ""}</code></td></tr>)}
      </tbody></table></div>
    </>
  );
}
