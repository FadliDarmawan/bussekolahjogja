/**
 * Template HTML murni: (data) => string. Tanpa akses DOM, jadi mudah diuji.
 * Navigasi memakai <a href="#/..."> biasa supaya setiap tampilan punya tautan sendiri.
 */
import { scheduleStatus, directionStatus, fmtTime } from "./schedule.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

export const href = (...parts) => "#/" + parts.filter(Boolean).map(encodeURIComponent).join("/");
const km = (n) => (n == null ? null : `${n.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`);

const svg = (body) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 5"/><path d="M14 11a5 5 0 0 0-7.07 0L4.8 13.12a5 5 0 0 0 7.07 7.07L13 19"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
};

/** "2026-11-25" -> "25 Nov" */
export const shortDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const untilText = (c) => (c.until && c.until !== c.from ? `s.d. ${shortDate(c.until)}` : "");

const FOOT = `<p class="foot">Jam dan rute dapat berubah. Konfirmasi ke Dinas Perhubungan setempat sebelum bepergian.</p>`;

/* ---------- filter layanan (tab di desktop, menu di mobile) ---------- */
export function tabsHTML({ services, routes, slug }) {
  const items = [
    { slug: "", label: "Semua layanan", color: "#171a21", n: routes.length },
    ...services.map((s) => ({ slug: s.slug, label: s.region, color: s.color, n: routes.filter((r) => r.service === s.slug).length })),
  ];
  return items
    .map(
      (i) => `<a class="tab" href="${href(i.slug)}" style="--c:${esc(i.color)}"${i.slug === slug ? ' aria-current="page"' : ""}>
        <i class="dot"></i>${esc(i.label)}<b>${i.n}</b></a>`
    )
    .join("");
}

/* ---------- baris rute (ringkas) ---------- */
/** "Dari Pakem dan Adisutjipto" / "Dari Wonosari". */
const originOf = (route, froms) => route.departFrom ?? froms.join(" dan ");

function whenHTML(status, route) {
  switch (status.state) {
    case "live":
      return `<div class="when live"><b><i class="pulse"></i>${fmtTime(status.time)}</b><small>baru berangkat</small></div>`;
    case "next":
      return `<div class="when"><b>${fmtTime(status.time)}</b><small>Dari ${esc(originOf(route, status.froms))}</small></div>`;
    case "done":
      return `<div class="when muted"><b>Selesai</b><small>hari ini</small></div>`;
    default:
      return `<div class="when muted"><b>–</b><small>belum ada jadwal</small></div>`;
  }
}

function closedWhen(route) {
  const c = route.closed;
  return `<div class="when closed"><b>Libur</b><small>${esc(c.weekly ? "hari ini" : untilText(c) || "hari ini")}</small></div>`;
}

function rowHTML(route, service) {
  const up = route.upcomingClosure ? `<span class="badge soon">Libur ${shortDate(route.upcomingClosure.from)}</span>` : "";
  const approx = route.geometryQuality === "approx" ? `<span class="badge warn">Jalur indikatif</span>` : "";
  return `<a class="row${route.closed ? " is-closed" : ""}" href="${href(route.service, route.id)}" style="--c:${esc(route.color)}">
    <div class="row-main"><h3>${esc(route.name)}</h3><span class="badge">${esc(route.program ?? service.name)}</span>${approx}${up}</div>
    ${route.closed ? closedWhen(route) : whenHTML(scheduleStatus(route), route)}
  </a>`;
}

const emptyHTML = (service) => `<div class="empty"><strong>Data rute ${esc(service.name)} belum tersedia.</strong>
  <span>Rute akan muncul di sini setelah data dari dinas setempat ditambahkan.</span></div>`;

/* ---------- daftar: semua layanan / satu layanan ---------- */
export function listHTML({ routes, services, slug }) {
  const service = services.find((s) => s.slug === slug);

  if (service) {
    const group = routes.filter((r) => r.service === slug);
    return `<a class="back" href="${href()}">${ICON.back}Semua layanan</a>
      <header class="list-head"><h2>${esc(service.name)}</h2><p>${esc(service.region)} · ${group.length} rute</p></header>
      ${group.length ? group.map((r) => rowHTML(r, service)).join("") : emptyHTML(service)}${FOOT}`;
  }

  const groups = services
    .map((s) => {
      const group = routes.filter((r) => r.service === s.slug);
      return `<section class="group"><h4 style="--c:${esc(s.color)}"><i class="dot"></i>${esc(s.region)}</h4>
        ${group.length ? group.map((r) => rowHTML(r, s)).join("") : `<p class="group-empty">Data rute belum tersedia.</p>`}</section>`;
    })
    .join("");
  return `<header class="list-head"><h2>Semua layanan</h2><p>${routes.length} rute di ${services.length} kabupaten</p></header>${groups}${FOOT}`;
}

/* ---------- detail rute ---------- */
function chipsHTML(dir, st) {
  return (dir.times ?? [])
    .map((t) => `<span class="time${st.time === t && st.state !== "done" ? ` ${st.state}` : ""}">${fmtTime(t)}</span>`)
    .join("");
}

function statusLine(route, dir, st) {
  const from = esc(route.departFrom ?? dir.from);
  switch (st.state) {
    case "live":
      return `Baru berangkat pukul ${fmtTime(st.time)} dari ${from}.`;
    case "next":
      return `Berikutnya pukul ${fmtTime(st.time)} dari ${from}.`;
    case "done":
      return st.later
        ? `Bus dari ${esc(dir.from)} sudah habis hari ini. Berikutnya melayani pukul ${fmtTime(st.later.time)} dari ${esc(st.later.dir.from)} ke ${esc(st.later.dir.to)}.`
        : "Tidak ada keberangkatan lagi hari ini.";
    default:
      return esc(dir.timesNote || "Belum ada jadwal untuk arah ini.");
  }
}

/** Catatan bila jadwal sedang digeser/diganti oleh admin. */
function changeHTML(dir) {
  const c = dir.change;
  if (!c) return "";
  const what = c.mode === "shift" && c.minutes ? `${c.minutes > 0 ? "digeser +" : "digeser "}${c.minutes} menit` : "diganti sementara";
  const until = c.until ? ` hingga ${shortDate(c.until)}` : "";
  return `<div class="shifted"><b>Jadwal ${what}${until}.</b>${c.note ? ` ${esc(c.note)}` : ""}
    <span>Jadwal biasa: <s>${(dir.baseTimes ?? []).map(fmtTime).join("  ")}</s></span></div>`;
}

function scheduleHTML(route, dir, expanded) {
  if (!route.directions.some((d) => d.times?.length)) {
    return `<div class="notice">${ICON.clock}<div><strong>Jam keberangkatan belum tersedia.</strong>
      <span>Jadwal akan ditampilkan di sini setelah data dari dinas setempat ditambahkan.</span></div></div>`;
  }

  const st = route.closed ? { state: "none" } : directionStatus(route, dir);
  const card = `<section class="when-card">
      <p class="wc-head">Berangkat dari <b>${esc(route.departFrom ?? dir.from)}</b>${dir.times?.length ? " · WIB" : ""}</p>
      ${dir.times?.length ? `<div class="times">${chipsHTML(dir, st)}</div>` : ""}
      <p class="wc-note">${route.closed ? "Tidak beroperasi selama libur." : statusLine(route, dir, st)}</p>
      ${changeHTML(dir)}
    </section>`;

  const rows = route.directions
    .map((d) => {
      const s = route.closed ? { state: "none" } : directionStatus(route, d);
      return `<li class="slot"><div class="slot-label"><strong>${esc(d.label)}</strong>
        <small>${d.times?.length ? `Berangkat dari ${esc(d.from)}` : esc(d.timesNote || "Tidak ada keberangkatan")}</small></div>
        ${d.times?.length ? `<div class="times sm">${chipsHTML(d, s)}</div>` : ""}</li>`;
    })
    .join("");

  return `${card}<details class="full-sched"${expanded ? " open" : ""}>
      <summary>Jadwal lengkap · WIB</summary><ul class="slots">${rows}</ul></details>`;
}

export function detailHTML({ route, service, dirId, expanded = false }) {
  const dir = route.directions.find((d) => d.id === dirId) || route.directions[0];

  const segment =
    route.directions.length > 1
      ? `<nav class="seg" aria-label="Arah perjalanan">${route.directions
          .map((d) => `<a href="${href(route.service, route.id, d.id)}"${d.id === dir.id ? ' aria-current="true"' : ""}>${esc(d.label)}</a>`)
          .join("")}</nav>`
      : "";

  const stopList = dir.stopNames?.length > 2
    ? `<h4 class="sec">Halte · ${dir.stopNames.length}</h4>
       <ol class="stoplist">${dir.stopNames.map((n) => `<li>${esc(n)}</li>`).join("")}</ol>`
    : "";

  const notices = route.geometryQuality === "approx"
    ? `<div class="notice warn">${ICON.info}<div><strong>Jalur di peta indikatif.</strong><span>Garis belum mengikuti jalan sebenarnya.</span></div></div>`
    : "";

  const rows = [
    ["Layanan", `${esc(route.program ?? service.name)} · ${esc(service.region)}`],
    ...(route.from === route.to
      ? [["Titik awal & akhir", esc(route.from)]]
      : [["Asal", esc(route.from)], ["Tujuan", esc(route.to)]]),
    route.lengthKm ? ["Panjang jalur", km(route.lengthKm)] : null,
  ].filter(Boolean);

  const c = route.closed;
  const banner = c
    ? `<div class="banner libur" role="status"><strong>Libur ${c.weekly ? "hari ini" : esc(untilText(c) || "hari ini")}</strong>
        <span>${esc(c.reason)}${c.until && c.until !== c.from && !c.weekly ? ` · ${shortDate(c.from)} – ${shortDate(c.until)}` : ""}</span>
        ${c.announcementId ? `<button type="button" class="linklike" data-open-announce="${c.announcementId}">Lihat pengumuman</button>` : ""}</div>`
    : route.upcomingClosure
      ? `<div class="banner soon" role="status"><strong>Libur mulai ${shortDate(route.upcomingClosure.from)}</strong>
          <span>${esc(route.upcomingClosure.reason)}${route.upcomingClosure.until !== route.upcomingClosure.from ? ` · s.d. ${shortDate(route.upcomingClosure.until)}` : ""}</span>
          ${route.upcomingClosure.announcementId ? `<button type="button" class="linklike" data-open-announce="${route.upcomingClosure.announcementId}">Lihat pengumuman</button>` : ""}</div>`
      : "";

  return `<a class="back" href="${href(route.service)}">${ICON.back}Semua rute ${esc(service.region)}</a>
    <header class="detail-head" style="--c:${esc(route.color)}">
      <h2>${esc(route.name)}</h2>
      <span class="badge">${esc(route.program ?? service.name)}</span>
    </header>
    ${banner}
    <div data-live-slot></div>
    ${segment}
    <div class="${c ? "sched-closed" : ""}" style="--c:${esc(route.color)}">${scheduleHTML(route, dir, expanded)}</div>
    ${notices}
    ${stopList}
    <h4 class="sec">Rincian</h4>
    <dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${route.note ? `<p class="note">${esc(route.note)}</p>` : ""}
    <button class="btn" type="button" data-copy>${ICON.link}<span>Salin tautan rute</span></button>
    ${FOOT}`;
}

export const loadingHTML = `<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;
export const errorHTML = (msg) => `<div class="empty"><strong>Data rute gagal dimuat.</strong><span>${esc(msg)}</span>
  <button class="btn" type="button" onclick="location.reload()">Coba lagi</button></div>`;

/** Kartu "posisi bus" di detail rute; diisi ulang tanpa merender detail lagi. */
export function liveCardHTML(buses, ago) {
  if (!buses.length) return "";
  const newest = buses.reduce((a, b) => (new Date(a.updatedAt) > new Date(b.updatedAt) ? a : b));
  return `<div class="live-card"><i class="pulse"></i><div><strong>${buses.length} bus terlacak</strong>
    <span>Posisi diperbarui ${esc(ago(newest.updatedAt))}</span></div></div>`;
}
