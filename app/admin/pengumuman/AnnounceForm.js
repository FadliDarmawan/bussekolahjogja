"use client";
import { useEffect, useRef, useState } from "react";

const TEMPLATES = [
  { id: "libur", name: "Libur hari besar / Hari Guru", kind: "libur", layout: "text", title: "Bus sekolah libur pada [tanggal]", body: "Dalam rangka [nama hari / acara], layanan bus sekolah tidak beroperasi pada [tanggal].\n\nLayanan kembali normal pada [tanggal masuk]." },
  { id: "perubahan", name: "Perubahan jadwal", kind: "perubahan", layout: "text", title: "Jadwal keberangkatan berubah", body: "Mulai [tanggal], jam keberangkatan bergeser [xx] menit menyesuaikan jam masuk sekolah.\n\nCek jam terbaru pada halaman rute." },
  { id: "info", name: "Informasi umum", kind: "info", layout: "text", title: "Informasi layanan bus sekolah", body: "[Isi informasi]" },
  { id: "poster", name: "Poster Dishub (gambar)", kind: "info", layout: "image", title: "Pengumuman Dinas Perhubungan", body: "Poster resmi dari Dinas Perhubungan.", imageAlt: "Poster pengumuman Dinas Perhubungan" },
];

export default function AnnounceForm({ action, scopeOptions, initial }) {
  const [f, setF] = useState({ kind: "info", layout: "text", title: "", body: "", imageUrl: "", imageAlt: "", scope: scopeOptions[0]?.value, startsAt: "", endsAt: "", popup: true, active: true, ...initial });
  const [html, setHtml] = useState("");
  const [up, setUp] = useState({ busy: false, msg: "" });
  const [err, setErr] = useState("");
  const card = useRef(null);
  // Validasi di peramban supaya isian tidak hilang; server tetap memeriksa ulang.
  const validate = () => {
    if (/\[[^\]]+\]/.test(`${f.title}\n${f.body}`)) return "Masih ada teks [dalam kurung] dari templat. Lengkapi dulu sebelum dipublikasikan.";
    if (f.layout === "image" && !/^(https?:\/\/|\/)/i.test(f.imageUrl || "")) return "Layout gambar memerlukan gambar (unggah atau isi URL).";
    return "";
  };
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  // Pratinjau memakai kartu yang sama persis dengan popup di situs publik.
  useEffect(() => {
    let dead = false;
    (async () => {
      card.current ??= (await import(/* webpackIgnore: true */ "/js/announce.js")).cardHTML;
      const label = scopeOptions.find((o) => o.value === f.scope)?.label;
      if (!dead) setHtml(card.current({ ...f, scopeLabel: f.scope === "all" ? undefined : label, startsAt: f.startsAt ? new Date(f.startsAt + ":00+07:00").toISOString() : new Date().toISOString() }));
    })();
    return () => { dead = true; };
  }, [f, scopeOptions]);

  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUp({ busy: true, msg: "" });
    const fd = new FormData(); fd.append("file", file);
    try {
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Gagal mengunggah");
      setF((s) => ({ ...s, imageUrl: j.url }));
      setUp({ busy: false, msg: "Gambar terunggah." });
    } catch (err) { setUp({ busy: false, msg: err.message }); }
  }

  return (
    <div className="split">
      <form action={action} className="card" onSubmit={(e) => { const m = validate(); setErr(m); if (m) e.preventDefault(); }}>
        {err && <div className="flash err" role="alert">{err}</div>}
        {f.id && <input type="hidden" name="id" value={f.id} />}
        <label htmlFor="tpl">Mulai dari templat</label>
        <select id="tpl" defaultValue="" onChange={(e) => { const t = TEMPLATES.find((x) => x.id === e.target.value); if (t) setF((s) => ({ ...s, ...t, id: s.id })); }}>
          <option value="">— pilih templat —</option>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>

        <div className="row">
          <div><label>Jenis</label><select name="kind" value={f.kind} onChange={set("kind")}><option value="info">Informasi</option><option value="libur">Libur</option><option value="perubahan">Perubahan jadwal</option><option value="penting">Penting</option></select></div>
          <div><label>Tampilan</label><select name="layout" value={f.layout} onChange={set("layout")}><option value="text">Teks</option><option value="image">Gambar (poster)</option></select></div>
        </div>
        <label htmlFor="title">Judul</label><input id="title" type="text" name="title" value={f.title} onChange={set("title")} required maxLength={120} />
        <label htmlFor="body">Isi (baris kosong = paragraf baru)</label><textarea id="body" name="body" value={f.body} onChange={set("body")} />

        {f.layout === "image" && (
          <>
            <label htmlFor="img">Gambar poster</label>
            <input id="img" type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} />
            <div className="hint">{up.busy ? "Mengunggah…" : up.msg || "PNG/JPG/WebP, maks. 4 MB. Atau tempel URL di bawah."}</div>
            <label htmlFor="iu">URL gambar</label><input id="iu" type="text" name="imageUrl" value={f.imageUrl} onChange={set("imageUrl")} placeholder="https://…" />
            <label htmlFor="ia">Deskripsi gambar (untuk pembaca layar)</label><input id="ia" type="text" name="imageAlt" value={f.imageAlt ?? ""} onChange={set("imageAlt")} />
          </>
        )}

        <label>Berlaku untuk</label>
        <select name="scope" value={f.scope} onChange={set("scope")}>{scopeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <div className="row">
          <div><label>Tayang mulai (WIB, kosong = sekarang)</label><input type="datetime-local" name="startsAt" value={f.startsAt} onChange={set("startsAt")} /></div>
          <div><label>Berakhir (WIB, kosong = manual)</label><input type="datetime-local" name="endsAt" value={f.endsAt} onChange={set("endsAt")} /></div>
        </div>
        <div className="checks" style={{ marginTop: 10 }}>
          <label><input type="checkbox" name="popup" checked={f.popup} onChange={set("popup")} /> Munculkan sebagai popup saat situs dibuka</label>
          <label><input type="checkbox" name="active" checked={f.active} onChange={set("active")} /> Aktif</label>
        </div>
        <div className="actions"><button type="submit">{f.id ? "Simpan perubahan" : "Publikasikan"}</button>{f.id && <a className="btn ghost" href="/admin/pengumuman">Batal</a>}</div>
      </form>
      <div className="preview"><div className="hint" style={{ marginBottom: 6 }}>Pratinjau popup</div><div className="frame"><div dangerouslySetInnerHTML={{ __html: html }} /></div></div>
    </div>
  );
}
