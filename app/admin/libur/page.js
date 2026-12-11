import { redirect } from "next/navigation";
import { sql } from "../../../lib/db.js";
import { currentUser } from "../../../lib/auth.js";
import { regionIndex, scopeOptions } from "../../../lib/admin-data.js";
import { addClosure, deleteClosure } from "../actions.js";
import { Flash, ScopeSelect, fmtDate, todayWIB } from "../ui.js";

export const dynamic = "force-dynamic";

export default async function Libur({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const [opts, idx, rows, anns] = await Promise.all([
    scopeOptions(user), regionIndex(),
    sql`select c.* from closures c where c.end_date >= (now() at time zone 'Asia/Jakarta')::date - 30 order by c.start_date`,
    sql`select id, title, scope_type, scope_id from announcements order by id desc limit 50`,
  ]);
  const labels = Object.fromEntries(opts.map((o) => [o.value, o.label]));
  const today = todayWIB();
  const list = rows.filter((r) => idx.visible(user, r.scope_type, r.scope_id));
  const annOpts = anns.filter((a) => idx.visible(user, a.scope_type, a.scope_id));
  return (
    <>
      <h2>Libur</h2>
      <p className="lead">Saat libur berlaku, rute tampil berlabel “Libur” dan digambar abu-abu putus-putus di peta.</p>
      <Flash sp={searchParams} />
      <form action={addClosure} className="card">
        <h3>Tambah libur</h3>
        <label>Berlaku untuk</label><ScopeSelect options={opts} />
        <div className="row">
          <div><label htmlFor="start">Mulai</label><input id="start" type="date" name="start" defaultValue={today} required /></div>
          <div><label htmlFor="end">Sampai (boleh kosong = 1 hari)</label><input id="end" type="date" name="end" /></div>
        </div>
        <label htmlFor="reason">Alasan (tampil ke publik)</label>
        <input id="reason" type="text" name="reason" placeholder="Contoh: Hari Guru Nasional" required maxLength={120} />
        <label htmlFor="announcement">Tautkan pengumuman (opsional)</label>
        <select id="announcement" name="announcement" defaultValue=""><option value="">— tanpa pengumuman —</option>
          {annOpts.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
        <div className="actions"><button type="submit">Simpan libur</button></div>
      </form>
      <div className="card"><h3>Daftar libur</h3>
        {list.length ? (
          <table><thead><tr><th>Tanggal</th><th>Berlaku untuk</th><th>Alasan</th><th></th></tr></thead><tbody>
            {list.map((c) => {
              const s = String(c.start_date).slice(0, 10), e = String(c.end_date).slice(0, 10);
              const state = e < today ? "selesai" : s <= today ? "berlaku" : "terjadwal";
              return (
                <tr key={c.id}>
                  <td>{fmtDate(s)}{e !== s && <> – {fmtDate(e)}</>}<div><span className={`pill ${state === "berlaku" ? "off" : ""}`}>{state}</span></div></td>
                  <td>{labels[c.scope_type === "all" ? "all" : `${c.scope_type}:${c.scope_id}`] ?? `${c.scope_type}`}</td>
                  <td>{c.reason}</td>
                  <td><form action={deleteClosure}><input type="hidden" name="id" value={c.id} /><button className="danger">Hapus</button></form></td>
                </tr>);
            })}
          </tbody></table>
        ) : <p className="muted">Belum ada libur.</p>}
      </div>
    </>
  );
}
