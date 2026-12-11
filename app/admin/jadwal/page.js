import { redirect } from "next/navigation";
import Link from "next/link";
import { sql } from "../../../lib/db.js";
import { currentUser } from "../../../lib/auth.js";
import { regionIndex, scopeOptions } from "../../../lib/admin-data.js";
import { isSuper } from "../../../lib/perm.js";
import { addScheduleChange, deleteScheduleChange, saveBaseTimes } from "../actions.js";
import { Flash, ScopeSelect, DAYS, fmtDate, todayWIB } from "../ui.js";

export const dynamic = "force-dynamic";

export default async function Jadwal({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const [opts, idx, changes, routes, dirKeys] = await Promise.all([
    scopeOptions(user, { types: ["service", "route"] }), regionIndex(),
    sql`select * from schedule_changes where valid_to is null or valid_to >= (now() at time zone 'Asia/Jakarta')::date - 7 order by id desc`,
    sql`select r.slug, r.name, r.id, s.name as service, s.region_id from routes r join services s on s.id = r.service_id order by s.sort, r.sort`,
    sql`select distinct key, label from directions order by key`,
  ]);
  const labels = Object.fromEntries(opts.map((o) => [o.value, o.label]));
  const myRoutes = routes.filter((r) => isSuper(user) || r.region_id === user.regionId);
  const sel = myRoutes.find((r) => r.slug === searchParams?.route);
  const dirs = sel ? await sql`select d.id, d.key, d.label, d.from_name, coalesce((select string_agg(time, ' ' order by time) from departures where direction_id = d.id), '') as times
                              from directions d where route_id = ${sel.id} order by d.sort, d.id` : [];
  const keyLabel = new Map(dirKeys.map((k) => [k.key, k.key]));
  const list = changes.filter((c) => idx.visible(user, c.scope_type, c.scope_id));
  return (
    <>
      <h2>Jadwal</h2>
      <p className="lead">Jam keberangkatan biasa, dan penyesuaian sementara (digeser atau diganti) mengikuti jam sekolah.</p>
      <Flash sp={searchParams} />

      <form action={addScheduleChange} className="card">
        <h3>Geser / ganti jadwal sementara</h3>
        <label>Berlaku untuk</label><ScopeSelect options={opts} />
        <div className="row">
          <div><label>Arah</label><select name="direction" defaultValue=""><option value="">Semua arah</option>{[...keyLabel.keys()].map((k) => <option key={k} value={k}>{k}</option>)}</select></div>
          <div><label>Cara</label><select name="mode" defaultValue="shift"><option value="shift">Geser ± menit</option><option value="replace">Ganti dengan jam baru</option></select></div>
        </div>
        <div className="row">
          <div><label>Geser (menit, negatif = lebih awal)</label><input type="number" name="minutes" placeholder="30" step="5" /></div>
          <div><label>Jam pengganti (jika “Ganti”)</label><input type="text" name="times" placeholder="06:30 07:30 13:30" /></div>
        </div>
        <div className="row">
          <div><label>Mulai</label><input type="date" name="from" defaultValue={todayWIB()} required /></div>
          <div><label>Sampai (kosong = tanpa batas)</label><input type="date" name="to" /></div>
        </div>
        <label>Hanya pada hari (kosong = setiap hari)</label>
        <div className="checks">{DAYS.map((d, i) => <label key={d}><input type="checkbox" name="weekday" value={i} />{d}</label>)}</div>
        <label>Catatan untuk publik</label><input type="text" name="note" placeholder="Contoh: Menyesuaikan jam masuk sekolah" maxLength={140} />
        <p className="hint">Bila ada beberapa penyesuaian yang cocok: rute mengalahkan layanan, arah tertentu mengalahkan semua arah, lalu yang terbaru. Penyesuaian tidak ditumpuk.</p>
        <div className="actions"><button type="submit">Simpan penyesuaian</button></div>
      </form>

      <div className="card"><h3>Penyesuaian aktif</h3>
        {list.length ? <table><thead><tr><th>Berlaku</th><th>Untuk</th><th>Perubahan</th><th></th></tr></thead><tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <td>{fmtDate(c.valid_from)}{c.valid_to ? <> – {fmtDate(c.valid_to)}</> : " →"}{c.weekdays?.length ? <div className="hint">{c.weekdays.map((d) => DAYS[d]).join(", ")}</div> : null}</td>
              <td>{labels[`${c.scope_type}:${c.scope_id}`] ?? c.scope_type}{c.direction_key && <div className="hint">arah: {c.direction_key}</div>}</td>
              <td>{c.mode === "shift" ? `${c.shift_minutes > 0 ? "+" : ""}${c.shift_minutes} menit` : `Ganti: ${c.times.join(" ")}`}{c.note && <div className="hint">{c.note}</div>}</td>
              <td><form action={deleteScheduleChange}><input type="hidden" name="id" value={c.id} /><button className="danger">Hapus</button></form></td>
            </tr>))}
        </tbody></table> : <p className="muted">Tidak ada penyesuaian aktif. Jadwal biasa dipakai.</p>}
      </div>

      <div className="card"><h3>Jadwal biasa (dasar)</h3>
        <p className="hint" style={{ marginTop: 0 }}>Pilih rute, lalu ubah jamnya. Untuk perubahan sementara gunakan penyesuaian di atas.</p>
        <div className="checks">{myRoutes.map((r) => <Link key={r.slug} className={`pill ${r.slug === sel?.slug ? "on" : ""}`} href={`/admin/jadwal?route=${r.slug}`}>{r.name}</Link>)}</div>
        {sel && (
          <form action={saveBaseTimes}>
            <input type="hidden" name="route" value={sel.slug} />
            {dirs.map((d) => (
              <div key={d.key}><label htmlFor={`t-${d.key}`}>{d.label} · berangkat dari {d.from_name}</label>
                <input id={`t-${d.key}`} type="text" name={`times_${d.key}`} defaultValue={d.times} placeholder="06:00 07:00 13:00" /></div>))}
            <p className="hint">Pisahkan dengan spasi atau koma. Format 24 jam, WIB. Kosongkan bila arah ini tidak punya jadwal.</p>
            <div className="actions"><button type="submit">Simpan jadwal dasar</button></div>
          </form>)}
      </div>
    </>
  );
}
