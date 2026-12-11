import Link from "next/link";
import { sql } from "../../lib/db.js";
import { currentUser } from "../../lib/auth.js";
import { redirect } from "next/navigation";
import { isSuper } from "../../lib/perm.js";
import { regionIndex } from "../../lib/admin-data.js";
import { todayWIB } from "./ui.js";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const idx = await regionIndex();
  const today = todayWIB();
  const [closures, changes, anns, log] = await Promise.all([
    sql`select scope_type, scope_id, start_date, end_date from closures where end_date >= ${today}`,
    sql`select scope_type, scope_id from schedule_changes where valid_to is null or valid_to >= ${today}`,
    sql`select scope_type, scope_id from announcements where active and (ends_at is null or ends_at >= now())`,
    isSuper(user) ? sql`select at, actor, action, entity from audit_log order by at desc limit 6` : sql`select at, actor, action, entity from audit_log where actor = ${user.username} order by at desc limit 6`,
  ]);
  const mine = (rows) => rows.filter((r) => idx.visible(user, r.scope_type, r.scope_id));
  const c = mine(closures), now = c.filter((x) => String(x.start_date).slice(0, 10) <= today);
  return (
    <>
      <h2>Ringkasan</h2>
      <p className="lead">{isSuper(user) ? "Seluruh DIY" : "Kabupaten Anda"} · hari ini {today} (WIB)</p>
      <div className="grid2">
        <div className="card"><div className="stat">{now.length}</div>Libur berlaku hari ini<div className="hint">{c.length - now.length} terjadwal ke depan</div></div>
        <div className="card"><div className="stat">{mine(changes).length}</div>Penyesuaian jadwal aktif</div>
        <div className="card"><div className="stat">{mine(anns).length}</div>Pengumuman tayang</div>
      </div>
      <div className="card"><h3>Tindakan cepat</h3>
        <div className="actions">
          <Link className="btn" href="/admin/libur">Tambah libur</Link>
          <Link className="btn ghost" href="/admin/jadwal">Geser jadwal</Link>
          <Link className="btn ghost" href="/admin/pengumuman">Buat pengumuman</Link>
        </div></div>
      <div className="card"><h3>Aktivitas terakhir</h3>
        {log.length ? <table><tbody>{log.map((l, i) => <tr key={i}><td>{new Date(l.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</td><td>{l.actor}</td><td>{l.action} {l.entity}</td></tr>)}</tbody></table> : <p className="muted">Belum ada aktivitas.</p>}
      </div>
    </>
  );
}
