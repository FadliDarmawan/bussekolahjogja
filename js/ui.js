/**
 * Template HTML murni: (data) => string. Tanpa akses DOM, jadi mudah diuji.
 * Navigasi memakai <a href="#/..."> biasa supaya setiap tampilan punya tautan sendiri.
 */
import { scheduleStatus, fmtTime } from "./schedule.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

export const href = (...parts) => "#/" + parts.filter(Boolean).map(encodeURIComponent).join("/");
const km = (n) => (n == null ? null : `${n.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`);

const svg = (body) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 5"/><path d="M14 11a5 5 0 0 0-7.07 0L4.8 13.12a5 5 0 0 0 7.07 7.07L13 19"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
};

/* ---------- tab layanan ---------- */
export function tabsHTML({ services, routes, slug }) {
  const items = [
    { slug: "", label: "Semua", color: "#171a21", n: routes.length },
    ...services.map((s) => ({ slug: s.slug, label: s.region, color: s.color, n: routes.filter((r) => r.service === s.slug).length })),
  ];
  return items
    .map(
      (i) => `<a class="tab" href="${href(i.slug)}" style="--c:${esc(i.color)}"${i.slug === slug ? ' aria-current="page"' : ""}>
        <i class="dot"></i>${esc(i.label)}<b>${i.n}</b></a>`
    )
    .join("");
}

/* ---------- blok waktu di kartu ---------- */
function whenHTML(status) {
  switch (status.state) {
    case "live":
      return `<div class="when live"><span class="when-label"><i class="pulse"></i>Baru berangkat</span><span class="when-val">${fmtTime(status.time)}</span></div>`;
    case "next":
      return `<div class="when"><span class="when-label">Berikutnya</span><span class="when-val">${fmtTime(status.time)}</span></div>`;
    case "done":
      return `<div class="when muted"><span class="when-label">Selesai</span><span class="when-val">hari ini</span></div>`;
    default:
      return `<div class="when muted"><span class="when-label">Jam berangkat</span><span class="when-val">belum ada</span></div>`;
  }
}

function cardHTML(route, service) {
  const meta = [`<span class="chip">${esc(service.name)}</span>`];
  if (route.lengthKm) meta.push(`<span class="chip">${km(route.lengthKm)}</span>`);
  if (route.geometryQuality === "approx") meta.push(`<span class="chip warn">Jalur indikatif</span>`);
  return `<a class="card" href="${href(route.service, route.id)}" style="--c:${esc(route.color)}">
    <span class="card-bar"></span>
    <div class="card-main">
      <h3>${esc(route.name)}</h3>
      <p>${esc(route.from)} → ${esc(route.to)}</p>
      <div class="chips">${meta.join("")}</div>
    </div>
    ${whenHTML(scheduleStatus(route))}
  </a>`;
}

/* ---------- daftar rute ---------- */
export function listHTML({ routes, services, slug }) {
  const bySlug = new Map(services.map((s) => [s.slug, s]));
  const visible = routes.filter((r) => !slug || r.service === slug);
  const service = bySlug.get(slug);

  const head = `<div class="list-head"><h2>${service ? esc(service.name) : "Semua layanan"}</h2>
    <p>${service ? esc(service.region) + " · " : ""}${visible.length} rute</p></div>`;

  let body;
  if (!visible.length) {
    body = `<div class="empty"><strong>Data rute ${service ? esc(service.name) : ""} belum tersedia.</strong>
      <span>Rute akan muncul di sini setelah data dari dinas setempat ditambahkan.</span></div>`;
  } else if (service) {
    body = visible.map((r) => cardHTML(r, service)).join("");
  } else {
    body = services
      .map((s) => {
        const group = visible.filter((r) => r.service === s.slug);
        return group.length
          ? `<section class="group"><h4 style="--c:${esc(s.color)}"><i class="dot"></i>${esc(s.name)} · ${esc(s.region)}</h4>${group.map((r) => cardHTML(r, s)).join("")}</section>`
          : "";
      })
      .join("");
  }

  const foot = `<p class="foot">Jam dan rute dapat berubah. Konfirmasi ke Dinas Perhubungan setempat sebelum bepergian.</p>`;
  return head + body + foot;
}

/* ---------- detail rute ---------- */
export function detailHTML({ route, service, dirId }) {
  const status = scheduleStatus(route);

  const segment =
    route.directions.length > 1
      ? `<nav class="seg" aria-label="Arah perjalanan">${route.directions
          .map((d) => `<a href="${href(route.service, route.id, d.id)}"${d.id === dirId ? ' aria-current="true"' : ""}>${esc(d.label)}</a>`)
          .join("")}</nav>`
      : "";

  const dir = route.directions.find((d) => d.id === dirId) || route.directions[0];
  const dirSub = dir.sub ? `<p class="dir-sub">${esc(dir.sub)}</p>` : "";
  const stopList = dir.stopNames?.length > 2
    ? `<h4 class="sec">Halte · ${dir.stopNames.length}</h4>
       <ol class="stoplist">${dir.stopNames.map((n) => `<li>${esc(n)}</li>`).join("")}</ol>`
    : "";

  const schedule = route.schedule?.length
    ? `<ul class="slots">${route.schedule
        .map((s) => {
          const chips = s.times
            .map((t) => {
              const hot = status.slot === s && status.time === t;
              const cls = hot ? (status.state === "live" ? " live" : " next") : "";
              return `<span class="time${cls}">${fmtTime(t)}</span>`;
            })
            .join("");
          return `<li class="slot"><span class="slot-label">${esc(s.label)}</span><span class="times">${chips}<small>WIB</small></span></li>`;
        })
        .join("")}</ul>`
    : `<div class="notice">${ICON.clock}<div><strong>Jam keberangkatan belum tersedia.</strong>
        <span>Jadwal akan ditampilkan di sini setelah data dari dinas setempat ditambahkan.</span></div></div>`;

  const notices = [];
  if (route.geometryQuality === "approx") {
    notices.push(`<div class="notice warn">${ICON.info}<div><strong>Jalur di peta indikatif.</strong><span>Garis belum mengikuti jalan sebenarnya.</span></div></div>`);
  }

  const rows = [
    ["Layanan", `${esc(service.name)} · ${esc(service.region)}`],
    ...(route.from === route.to
      ? [["Titik awal & akhir", esc(route.from)]]
      : [["Asal", esc(route.from)], ["Tujuan", esc(route.to)]]),
    route.lengthKm ? ["Panjang jalur", km(route.lengthKm)] : null,
  ].filter(Boolean);

  return `<a class="back" href="${href(route.service)}">${ICON.back}Semua rute ${esc(service.region)}</a>
    <header class="detail-head" style="--c:${esc(route.color)}">
      <span class="swatch"></span>
      <div><h2>${esc(route.name)}</h2><p>${esc(service.name)} · ${esc(service.region)}</p></div>
    </header>
    ${segment}${dirSub}
    <h4 class="sec">Jam keberangkatan</h4>
    ${schedule}
    ${notices.join("")}
    ${stopList}
    <h4 class="sec">Rincian</h4>
    <dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${route.note ? `<p class="note">${esc(route.note)}</p>` : ""}
    <button class="btn" type="button" data-copy>${ICON.link}<span>Salin tautan rute</span></button>
    <p class="foot">Jam dan rute dapat berubah. Konfirmasi ke Dinas Perhubungan setempat sebelum bepergian.</p>`;
}

export const loadingHTML = `<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;
export const errorHTML = (msg) => `<div class="empty"><strong>Data rute gagal dimuat.</strong><span>${esc(msg)}</span>
  <button class="btn" type="button" onclick="location.reload()">Coba lagi</button></div>`;
