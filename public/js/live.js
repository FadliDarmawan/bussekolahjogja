/**
 * Lapisan posisi bus (GPS): penanda yang bergerak halus di atas peta.
 * Sumber data: GET /api/live  ->  { buses: [{ id, routeId, dirId, lng, lat, heading, speed, updatedAt }] }
 * Mode demo (?demo=live): bus simulasi berjalan sepanjang polyline, tanpa server.
 */
const STALE_MS = 120_000; // lebih dari 2 menit tanpa pembaruan -> abu-abu
const POLL_MS = 10_000;

const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;

function bearing([x1, y1], [x2, y2]) {
  const r = Math.PI / 180;
  const dl = (x2 - x1) * r;
  const y = Math.sin(dl) * Math.cos(y2 * r);
  const x = Math.cos(y1 * r) * Math.sin(y2 * r) - Math.sin(y1 * r) * Math.cos(y2 * r) * Math.cos(dl);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

const ARROW = `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="arrow" d="M20 3 31 31 20 25 9 31Z"/></svg>`;

export function ago(iso, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso)) / 1000));
  if (s < 5) return "baru saja";
  if (s < 60) return `${s} dtk lalu`;
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  return `${Math.floor(s / 3600)} jam lalu`;
}

/**
 * @param {maplibregl.Map} map
 * @param {{routeById: Map, onChange?: (buses:any[])=>void, onOpenRoute?: (routeId:string)=>void}} opts
 */
export function createLive(map, { routeById, onChange, onOpenRoute }) {
  const markers = new Map(); // id -> { marker, el, from, to, t0, bus }
  let buses = [];
  let filter = { slug: "", routeId: "" };
  let timer = 0;
  let raf = 0;
  let demo = null;
  // Ikon mengecil bertahap saat peta di-zoom out (14px di zoom ≤10, 24px di zoom ≥15).
  const syncZoom = () => {
    const px = Math.max(14, Math.min(24, 14 + (map.getZoom() - 10) * 2));
    map.getContainer().style.setProperty("--bus", `${px.toFixed(1)}px`);
  };
  map.on("zoom", syncZoom);
  syncZoom();

  const visible = (b) => {
    const r = routeById.get(b.routeId);
    if (!r) return false;
    if (filter.routeId) return b.routeId === filter.routeId;
    return !filter.slug || r.service === filter.slug;
  };

  function popupHTML(b) {
    const r = routeById.get(b.routeId);
    const dir = r?.directions.find((d) => d.id === b.dirId);
    return `<div class="bus-pop"><b>${r ? r.name : b.routeId}</b>
      ${dir ? `<span>${dir.label}</span>` : ""}
      <small>${b.speed != null ? `${Math.round(b.speed)} km/jam · ` : ""}diperbarui ${ago(b.updatedAt)}</small>
      <a href="#/${r?.service}/${b.routeId}">Lihat rute</a></div>`;
  }

  function ensure(b) {
    let m = markers.get(b.id);
    const r = routeById.get(b.routeId);
    if (!m) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "bus";
      el.innerHTML = ARROW;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        new maplibregl.Popup({ offset: 22, closeButton: false, className: "bus-popup" })
          .setLngLat(m.marker.getLngLat()).setHTML(popupHTML(m.bus)).addTo(map);
        onOpenRoute?.(m.bus.routeId);
      });
      const marker = new maplibregl.Marker({ element: el, rotationAlignment: "viewport", pitchAlignment: "viewport" })
        .setLngLat([b.lng, b.lat]).addTo(map);
      m = { marker, el, from: { lng: b.lng, lat: b.lat, heading: b.heading ?? 0 }, to: null, t0: 0, bus: b };
      markers.set(b.id, m);
    }
    el_update(m, b, r);
    return m;
  }

  function el_update(m, b, r) {
    m.bus = b;
    m.el.style.setProperty("--c", r?.color ?? "#171a21");
    m.el.classList.toggle("stale", Date.now() - new Date(b.updatedAt) > STALE_MS);
    m.el.setAttribute("aria-label", `Bus ${r?.name ?? b.routeId}, diperbarui ${ago(b.updatedAt)}`);
  }

  /** Terima daftar posisi terbaru. */
  function update(next) {
    buses = next;
    const seen = new Set();
    const now = performance.now();
    for (const b of next) {
      seen.add(b.id);
      const m = ensure(b);
      const cur = m.marker.getLngLat();
      m.from = { lng: cur.lng, lat: cur.lat, heading: m.to?.heading ?? m.from.heading };
      m.to = { lng: b.lng, lat: b.lat, heading: b.heading ?? m.from.heading };
      m.t0 = now;
      m.el.hidden = !visible(b);
    }
    for (const [id, m] of markers) if (!seen.has(id)) { m.marker.remove(); markers.delete(id); }
    onChange?.(next.filter(visible));
    if (!raf) raf = requestAnimationFrame(tick);
  }

  /** Geser halus ke posisi baru selama ~1 dtk. */
  function tick(ts) {
    let moving = false;
    for (const m of markers.values()) {
      if (!m.to) continue;
      const k = Math.min(1, (ts - m.t0) / 1000);
      m.marker.setLngLat([lerp(m.from.lng, m.to.lng, k), lerp(m.from.lat, m.to.lat, k)]);
      m.el.firstElementChild.style.transform = `rotate(${lerpAngle(m.from.heading, m.to.heading, k)}deg)`;
      if (k < 1) moving = true;
    }
    raf = moving ? requestAnimationFrame(tick) : 0;
  }

  async function poll() {
    if (document.hidden) return;
    try {
      const res = await fetch("/api/live", { cache: "no-store" });
      if (res.ok) update((await res.json()).buses ?? []);
    } catch { /* jaringan putus: pertahankan posisi terakhir */ }
  }

  /* ---------- demo: bus simulasi di sepanjang polyline ---------- */
  function startDemo(routes) {
    const fleet = [];
    routes.filter((r) => !r.closed).forEach((r, i) => {
      const d = r.directions[0];
      if (!d?.geometry?.length) return;
      const pts = d.geometry;
      const cum = [0];
      for (let j = 1; j < pts.length; j++) {
        const dx = (pts[j][0] - pts[j - 1][0]) * 111_320 * Math.cos(pts[j][1] * Math.PI / 180);
        const dy = (pts[j][1] - pts[j - 1][1]) * 110_540;
        cum.push(cum[j - 1] + Math.hypot(dx, dy));
      }
      fleet.push({ id: `demo-${r.id}`, route: r, dir: d, pts, cum, total: cum.at(-1), offset: (i * 0.23) % 1 });
    });
    const t0 = Date.now();
    const frame = () => {
      const t = (Date.now() - t0) / 1000;
      update(fleet.map((f) => {
        const speed = 9 * 8; // m/dtk x8 agar gerakan terlihat
        const s = (f.offset * f.total + t * speed) % f.total;
        let j = f.cum.findIndex((c) => c >= s);
        if (j < 1) j = 1;
        const k = (s - f.cum[j - 1]) / ((f.cum[j] - f.cum[j - 1]) || 1);
        const [a, b] = [f.pts[j - 1], f.pts[j]];
        return { id: f.id, routeId: f.route.id, dirId: f.dir.id, lng: lerp(a[0], b[0], k), lat: lerp(a[1], b[1], k),
          heading: bearing(a, b), speed: 28 + 6 * Math.sin(t / 5 + f.offset * 9), updatedAt: new Date().toISOString() };
      }));
    };
    frame();
    demo = setInterval(frame, 1000);
  }

  return {
    start({ demoRoutes } = {}) {
      if (demoRoutes) return startDemo(demoRoutes);
      poll();
      timer = setInterval(poll, POLL_MS);
      document.addEventListener("visibilitychange", () => !document.hidden && poll());
    },
    stop() { clearInterval(timer); clearInterval(demo); },
    setFilter(f) {
      filter = f;
      for (const m of markers.values()) m.el.hidden = !visible(m.bus);
      onChange?.(buses.filter(visible));
    },
    buses: () => buses.filter(visible),
    busesOf: (routeId) => buses.filter((b) => b.routeId === routeId),
  };
}
