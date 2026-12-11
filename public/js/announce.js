/**
 * Kartu pengumuman bersama: dipakai popup di situs publik DAN pratinjau langsung di halaman admin.
 * Murni (data) => HTML string, tanpa ketergantungan modul lain.
 */
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const svg = (b) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${b}</svg>`;

export const KINDS = {
  info:      { label: "Informasi",        icon: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>') },
  libur:     { label: "Libur",            icon: svg('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>') },
  perubahan: { label: "Perubahan jadwal", icon: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') },
  penting:   { label: "Penting",          icon: svg('<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4M12 17h.01"/>') },
};

/** Hanya izinkan http(s) dan path relatif untuk gambar. */
export const safeUrl = (u) => (typeof u === "string" && /^(https?:\/\/|\/)/i.test(u.trim()) ? u.trim() : "");

const paragraphs = (t) =>
  String(t ?? "").trim().split(/\n{2,}/).filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

const fmtDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
};

/** Satu kartu pengumuman. layout: "text" | "image". */
export function cardHTML(a) {
  const kind = KINDS[a.kind] ? a.kind : "info";
  const img = a.layout === "image" ? safeUrl(a.imageUrl) : "";
  const date = fmtDate(a.startsAt);
  const meta = [a.scopeLabel ? `Berlaku: ${esc(a.scopeLabel)}` : "Berlaku: semua layanan", date].filter(Boolean).join(" · ");
  return `<article class="ann ann-${kind}${img ? " has-img" : ""}">
    ${img ? `<a class="ann-img" href="${esc(img)}" target="_blank" rel="noopener"><img src="${esc(img)}" alt="${esc(a.imageAlt || a.title || "Pengumuman")}" loading="lazy"></a>` : ""}
    <div class="ann-body">
      <span class="ann-kind">${KINDS[kind].icon}${KINDS[kind].label}</span>
      <h3>${esc(a.title || "Judul pengumuman")}</h3>
      ${paragraphs(a.body)}
      <small class="ann-meta">${meta}</small>
    </div>
  </article>`;
}

/** Templat awal untuk admin: mengisi formulir dengan satu klik. */
export const TEMPLATES = [
  { id: "libur", name: "Libur hari besar / Hari Guru", kind: "libur", layout: "text",
    title: "Bus sekolah libur pada [tanggal]", body: "Dalam rangka [nama hari / acara], layanan bus sekolah tidak beroperasi pada [tanggal].\n\nLayanan kembali normal pada [tanggal masuk]." },
  { id: "perubahan", name: "Perubahan jadwal", kind: "perubahan", layout: "text",
    title: "Jadwal keberangkatan berubah", body: "Mulai [tanggal], jam keberangkatan bergeser [xx] menit menyesuaikan jam masuk sekolah.\n\nCek jam terbaru pada halaman rute." },
  { id: "info", name: "Informasi umum", kind: "info", layout: "text",
    title: "Informasi layanan bus sekolah", body: "[Isi informasi]" },
  { id: "poster", name: "Poster Dishub (gambar)", kind: "info", layout: "image",
    title: "Pengumuman Dinas Perhubungan", body: "Poster resmi dari Dinas Perhubungan.", imageUrl: "", imageAlt: "Poster pengumuman Dinas Perhubungan" },
];
