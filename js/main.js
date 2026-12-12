import { CONFIG } from "./config.js";
import { createRouter } from "./router.js";
import { createMap } from "./map.js";
import { tabsHTML, listHTML, detailHTML, loadingHTML, errorHTML, href } from "./ui.js";

const $ = (sel) => document.querySelector(sel);
const panel = $("#panel");
const body = $("#panel-body");
const isDesktop = () => matchMedia("(min-width: 900px)").matches;

/* ---------- bottom sheet (mobile): closed / half / full ---------- */
const SNAPS = ["closed", "half", "full"];
const handle = $("#sheet-handle");
let onSnap = null; // diisi saat boot: sesuaikan kamera peta dengan tinggi panel yang baru
let snapTimer = 0;

function setSnap(name) {
  panel.dataset.snap = name;
  handle.setAttribute("aria-expanded", String(name !== "closed"));
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => onSnap?.(), 260); // setelah animasi tinggi selesai
}

function initSheet() {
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
    panel.style.height = `${Math.max(56, startH + dy)}px`;
  });
  const end = (e) => {
    if (!panel.classList.contains("dragging")) return;
    panel.classList.remove("dragging");
    panel.style.height = "";
    const cur = SNAPS.indexOf(panel.dataset.snap);
    if (!moved) return setSnap(cur === 0 ? "half" : cur === 1 ? "closed" : "half"); // ketuk: buka / tutup
    const dy = startY - e.clientY;
    setSnap(SNAPS[Math.max(0, Math.min(SNAPS.length - 1, cur + (dy > 40 ? 1 : dy < -40 ? -1 : 0)))]);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

/* ---------- menu filter layanan (mobile) ---------- */
const menuBtn = $("#menu-btn");
function setMenu(open) {
  document.body.classList.toggle("menu-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
}
function initMenu() {
  menuBtn.addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
  $("#tabs").addEventListener("click", (e) => e.target.closest("a") && setMenu(false));
  document.addEventListener("click", (e) => !e.target.closest(".topbar") && setMenu(false));
  document.addEventListener("keydown", (e) => e.key === "Escape" && setMenu(false));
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

/** Bus sekolah tidak beroperasi Sabtu & Minggu (WIB). */
const isWeekendWIB = () => /^(Sat|Sun)$/.test(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", weekday: "short" }).format(new Date()));

/** Pada akhir pekan semua rute ditandai libur (memakai tampilan libur yang sama di daftar, detail, dan peta). */
function applyWeekend(routes) {
  const off = isWeekendWIB();
  for (const r of routes) r.closed = off ? { reason: "Bus sekolah tidak beroperasi pada hari Sabtu dan Minggu.", weekly: true } : null;
  return off;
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
  const weekendAtBoot = applyWeekend(routes);
  const serviceBySlug = new Map(services.map((s) => [s.slug, s]));
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const router = createRouter(data);

  const mapCtl = createMap({
    container: "map",
    onRouteClick: (id) => (location.hash = href(routeById.get(id).service, id)),
  });

  let lastKey = "";
  let lastRouteId = "";
  let scheduleOpen = false; // "Jadwal lengkap" tetap terbuka saat tampilan dirender ulang

  function paint(state) {
    const route = routeById.get(state.routeId);
    const service = serviceBySlug.get(state.slug);

    $("#tabs").innerHTML = tabsHTML({ services, routes, slug: state.slug });
    $("#menu-label").textContent = service ? service.region : "Semua layanan";
    $("#sheet-title").textContent = route ? route.name : service ? `${service.name} · ${service.region}` : "Semua layanan";
    body.innerHTML = route
      ? detailHTML({ route, service: serviceBySlug.get(route.service), dirId: state.dirId, expanded: scheduleOpen })
      : listHTML({ routes, services, slug: state.slug });

    document.title = route ? `${route.name} · Bus Sekolah Hub` : "Bus Sekolah Hub · Aplikasi Terintegrasi Bus Sekolah Jogja";
  }

  function fitMap(state) {
    const visible = routes.filter((r) => !state.slug || r.service === state.slug);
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
    const changed = key !== lastKey;
    lastKey = key;
    paint(state);
    setMenu(false);
    if (!changed) return;

    body.scrollTop = 0;
    if (!isDesktop() && state.routeId && state.routeId !== lastRouteId && panel.dataset.snap === "closed") setSnap("half");
    lastRouteId = state.routeId;
    fitMap(state);
  });

  onSnap = () => fitMap(router.get());

  // Status "sedang beroperasi / berikutnya" diperbarui tiap menit tanpa menggeser peta atau scroll.
  setInterval(() => {
    if (isWeekendWIB() !== weekendAtBoot) return location.reload(); // pergantian hari (Jumat -> Sabtu, Minggu -> Senin)
    const y = body.scrollTop;
    paint(router.get());
    body.scrollTop = y;
  }, 60_000);

  body.addEventListener("toggle", (e) => {
    if (e.target.matches?.("details.full-sched")) scheduleOpen = e.target.open;
  }, true);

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
initMenu();
boot();
