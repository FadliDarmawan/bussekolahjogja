import { redirect } from "next/navigation";
import Link from "next/link";
import { sql } from "../../../lib/db.js";
import { currentUser } from "../../../lib/auth.js";
import { isSuper } from "../../../lib/perm.js";
import { saveRoute } from "../actions.js";
import { Flash, DAYS } from "../ui.js";

export const dynamic = "force-dynamic";

export default async function Rute({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const all = await sql`select r.slug, r.name, r.note, r.active, r.operating_days, s.name as service, s.region_id from routes r join services s on s.id = r.service_id order by s.sort, r.sort`;
  const routes = all.filter((r) => isSuper(user) || r.region_id === user.regionId);
  const sel = routes.find((r) => r.slug === searchParams?.route);
  return (
    <>
      <h2>Rute</h2>
      <p className="lead">Catatan rute, hari operasi, dan menonaktifkan rute. Geometri jalur (KMZ) belum bisa diubah dari sini.</p>
      <Flash sp={searchParams} />
      <div className="card"><div className="checks">{routes.map((r) => <Link key={r.slug} className={`pill ${r.slug === sel?.slug ? "on" : ""}`} href={`/admin/rute?route=${r.slug}`}>{r.name}{!r.active && " (nonaktif)"}</Link>)}</div></div>
      {sel && (
        <form action={saveRoute} className="card">
          <h3>{sel.name} <span className="pill">{sel.service}</span></h3>
          <input type="hidden" name="route" value={sel.slug} />
          <label>Hari operasi</label>
          <div className="checks">{DAYS.map((d, i) => <label key={d}><input type="checkbox" name="day" value={i} defaultChecked={sel.operating_days.includes(i)} />{d}</label>)}</div>
          <p className="hint">Di luar hari ini rute otomatis tampil “Libur”.</p>
          <label htmlFor="note">Catatan rute</label><textarea id="note" name="note" defaultValue={sel.note ?? ""} />
          <label className="checks" style={{ marginTop: 12 }}><span><input type="checkbox" name="active" defaultChecked={sel.active} /> Tampilkan rute di situs</span></label>
          <div className="actions"><button type="submit">Simpan</button></div>
        </form>)}
    </>
  );
}
