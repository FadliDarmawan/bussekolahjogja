import { redirect } from "next/navigation";
import { sql } from "../../../lib/db.js";
import { currentUser } from "../../../lib/auth.js";
import { regionIndex, scopeOptions } from "../../../lib/admin-data.js";
import { isoToWibInput } from "../../../lib/perm.js";
import { saveAnnouncement, deleteAnnouncement, toggleAnnouncement } from "../actions.js";
import { Flash, fmtDate } from "../ui.js";
import AnnounceForm from "./AnnounceForm.js";

export const dynamic = "force-dynamic";

export default async function Pengumuman({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const [opts, idx, rows] = await Promise.all([scopeOptions(user), regionIndex(), sql`select * from announcements order by id desc limit 100`]);
  const labels = Object.fromEntries(opts.map((o) => [o.value, o.label]));
  const list = rows.filter((a) => idx.visible(user, a.scope_type, a.scope_id));
  const editing = list.find((a) => String(a.id) === searchParams?.edit);
  const initial = editing && {
    id: editing.id, kind: editing.kind, layout: editing.layout, title: editing.title, body: editing.body ?? "", imageUrl: editing.image_url ?? "",
    imageAlt: editing.image_alt ?? "", scope: editing.scope_type === "all" ? "all" : `${editing.scope_type}:${editing.scope_id}`,
    startsAt: isoToWibInput(editing.starts_at), endsAt: isoToWibInput(editing.ends_at), popup: editing.popup, active: editing.active,
  };
  return (
    <>
      <h2>Pengumuman</h2>
      <p className="lead">Popup teks atau poster gambar (mis. unggahan Dishub). Pengunjung melihat tiap pengumuman satu kali, dan bisa membukanya lagi dari ikon lonceng.</p>
      <Flash sp={searchParams} />
      <AnnounceForm key={editing?.id ?? "new"} action={saveAnnouncement} scopeOptions={opts} initial={initial} />
      <div className="card"><h3>Daftar pengumuman</h3>
        {list.length ? <table><thead><tr><th>Judul</th><th>Untuk</th><th>Status</th><th></th></tr></thead><tbody>
          {list.map((a) => {
            const over = a.ends_at && new Date(a.ends_at) < new Date();
            return (
              <tr key={a.id}><td><b>{a.title}</b><div className="hint">{a.kind} · {a.layout === "image" ? "gambar" : "teks"} · {fmtDate(a.starts_at)}</div></td>
                <td>{labels[a.scope_type === "all" ? "all" : `${a.scope_type}:${a.scope_id}`] ?? a.scope_type}</td>
                <td><span className={`pill ${a.active && !over ? "on" : "off"}`}>{over ? "berakhir" : a.active ? "tayang" : "tersembunyi"}</span></td>
                <td className="actions" style={{ margin: 0 }}>
                  <a className="btn ghost" href={`/admin/pengumuman?edit=${a.id}`}>Ubah</a>
                  <form action={toggleAnnouncement}><input type="hidden" name="id" value={a.id} /><button className="ghost">{a.active ? "Sembunyikan" : "Tayangkan"}</button></form>
                  <form action={deleteAnnouncement}><input type="hidden" name="id" value={a.id} /><button className="danger">Hapus</button></form></td></tr>);
          })}
        </tbody></table> : <p className="muted">Belum ada pengumuman.</p>}
      </div>
    </>
  );
}
