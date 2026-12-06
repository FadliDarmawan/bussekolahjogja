import { CONFIG } from "./config.js";
import { createRouter } from "./router.js";
import { createMap } from "./map.js";
import { tabsHTML, listHTML, detailHTML, loadingHTML, errorHTML, href } from "./ui.js";

const $ = (sel) => document.querySelector(sel);
const panel = $("#panel");
const body = $("#panel-body");
const isDesktop = () => matchMedia("(min-width: 900px)").matches;

/* ---------- bottom sheet (mobile) ---------- */
const SNAPS = ["peek", "half", "full"];
const setSnap = (name) => (panel.dataset.snap = name);

function initSheet() {
  const handle = $("#sheet-handle");
  let startY = 0;
  let startH = 0;
  let moved = false;

  handle.addEventListener("pointerdown", (e) => {
    startY = e.clientY;
    startH = panel.offsetHeight;
    moved = false;
    handle.setPointerCapture(e.pointerId);
    panel.classList.add("dragging");
  });
  handle.addEventListener("pointermove", (e) => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    panel.style.height = `${Math.max(110, startH + dy)}px`;
  });
  const end = (e) => {
    if (!panel.classList.contains("dragging")) return;
    panel.classList.remove("dragging");
    const cur = SNAPS.indexOf(panel.dataset.snap);
    const dy = startY - e.clientY;
    panel.style.height = "";
    if (!moved) return setSnap(SNAPS[(cur + 1) % SNAPS.length]); // ketuk = ganti ukuran
    setSnap(SNAPS[Math.max(0, Math.min(SNAPS.length - 1, cur + (dy > 40 ? 1 : dy < -40 ? -1 : 0)))]);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

/* ---------- aplikasi ---------- */
/** Ambil kunci dari /api/env (Vercel). Gagal/kosong -> pakai nilai dari env.js. */
async function loadEnv() {
  try {
    const res = await fetch("/api/env", { cache: "no-store" });
    if (!res.ok) return;
    const env = await res.json();
    if (env.protomapsApiKey) CONFIG.protomapsApiKey = env.protomapsApiKey;
    if (env.pmtilesUrl) CONFIG.pmtilesUrl = env.pmtilesUrl;
  } catch { /* lokal / tanpa fungsi serverless */ }
  if (!CONFIG.protomapsApiKey && !CONFIG.pmtilesUrl) {
    console.warn("PROTOMAPS_API_KEY tidak terbaca: peta memakai OSM sementara. Cek Environment Variables Vercel lalu redeploy.");
  }
}

async function boot() {
  await loadEnv();
  body.innerHTML = loadingHTML;

  let data;
  try {
    const res = await fetch(CONFIG.dataUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (err) {
    body.innerHTML = errorHTML(err.message);
    return;
  }

  const { services, routes } = data;
  const serviceBySlug = new Map(services.map((s) => [s.slug, s]));
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const router = createRouter(data);

  const mapCtl = createMap({
    container: "map",
    onRouteClick: (id) => (location.hash = href(routeById.get(id).service, id)),
  });

  let lastKey = "";
  let lastRouteId = "";

  function render(state, { fit }) {
    const route = routeById.get(state.routeId);
    const visible = routes.filter((r) => !state.slug || r.service === state.slug);

    $("#tabs").innerHTML = tabsHTML({ services, routes, slug: state.slug });
    body.innerHTML = route
      ? detailHTML({ route, service: serviceBySlug.get(route.service), dirId: state.dirId })
      : listHTML({ routes, services, slug: state.slug });

    document.title = route ? `${route.name} · Bus Sekolah Hub` : "Bus Sekolah Hub · Aplikasi Terintegrasi Bus Sekolah Jogja";

    if (!fit) return;
    body.scrollTop = 0;
    if (!isDesktop() && route && route.id !== lastRouteId) setSnap("half");
    lastRouteId = state.routeId;

    // Beri ruang agar rute tidak tertutup bottom sheet di mobile.
    const pad = isDesktop() ? 56 : 28;
    const bottom = isDesktop() ? 56 : panel.offsetHeight + 24;
    mapCtl.show({
      routes: visible,
      selectedId: state.routeId,
      dirId: state.dirId,
      service: serviceBySlug.get(state.slug),
      fit: true,
      padding: { top: pad, left: pad, right: pad, bottom },
    });
  }

  router.subscribe((state) => {
    // Kunci memuat layanan, rute, dan arah: tiap perubahan menggambar ulang peta dan memindahkan kamera.
    const key = `${state.slug}|${state.routeId}|${state.dirId}`;
    render(state, { fit: key !== lastKey });
    lastKey = key;
  });

  // Status "sedang beroperasi / berikutnya" diperbarui tiap menit tanpa menggeser peta atau scroll.
  setInterval(() => {
    const y = body.scrollTop;
    render(router.get(), { fit: false });
    body.scrollTop = y;
  }, 60_000);

  // Salin tautan rute.
  body.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-copy]");
    if (!btn) return;
    try {
      await navigator.clipboard.writeText(location.href);
      btn.querySelector("span").textContent = "Tautan disalin";
    } catch {
      prompt("Salin tautan ini:", location.href);
    }
    setTimeout(() => btn.querySelector("span") && (btn.querySelector("span").textContent = "Salin tautan rute"), 1800);
  });

  matchMedia("(min-width: 900px)").addEventListener("change", () => mapCtl.resize());
}

initSheet();
boot();
