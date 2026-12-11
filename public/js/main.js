import { CONFIG } from "./config.js";
import { createRouter } from "./router.js";
import { createMap } from "./map.js";
import { tabsHTML, listHTML, detailHTML, liveCardHTML, loadingHTML, errorHTML, href } from "./ui.js";
import { cardHTML } from "./announce.js";
import { createLive, ago } from "./live.js";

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

/** Data hidup dari /api/public; bila gagal pakai snapshot statis (tanpa libur/pengumuman). */
async function fetchData() {
  for (const url of [CONFIG.dataUrl, CONFIG.fallbackDataUrl]) {
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (res.ok) return await res.json();
    } catch { /* coba sumber berikutnya */ }
  }
  throw new Error("Tidak dapat memuat data rute.");
}

/* ---------- pengumuman (popup + lonceng) ---------- */
const seenKey = (a) => `bsh.seen.${a.id}.${a.updatedAt ?? ""}`;
const wasSeen = (a) => { try { return !!localStorage.getItem(seenKey(a)); } catch { return false; } };
const markSeen = (a) => { try { localStorage.setItem(seenKey(a), "1"); } catch { /* mode privat */ } };

function initAnnouncements(getList) {
  const root = $("#announce");
  let list = [];
  let i = 0;
  let opener = null;

  const show = () => {
    $("#announce-card").innerHTML = cardHTML(list[i]);
    $("#ann-pos").textContent = `${i + 1} / ${list.length}`;
    $("#ann-prev").disabled = i === 0;
    $("#ann-next").disabled = i === list.length - 1;
    $(".announce-nav").classList.toggle("single", list.length === 1);
    markSeen(list[i]);
  };
  const close = () => {
    root.hidden = true;
    document.body.classList.remove("modal-open");
    updateBell(getList());
    opener?.focus?.();
  };
  const open = (items, start = 0) => {
    if (!items.length) return;
    list = items; i = start; opener = document.activeElement;
    show();
    root.hidden = false;
    document.body.classList.add("modal-open");
    $("#ann-close").focus();
  };

  root.addEventListener("click", (e) => e.target.closest("[data-close]") && close());
  $("#ann-prev").addEventListener("click", () => { i--; show(); });
  $("#ann-next").addEventListener("click", () => { i++; show(); });
  document.addEventListener("keydown", (e) => {
    if (root.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft" && i > 0) { i--; show(); }
    if (e.key === "ArrowRight" && i < list.length - 1) { i++; show(); }
  });
  $("#bell-btn").addEventListener("click", () => open(getList()));
  return { open, close };
}

function updateBell(list) {
  const btn = $("#bell-btn");
  btn.hidden = !list.length;
  const unseen = list.filter((a) => !wasSeen(a)).length;
  $("#bell-count").textContent = unseen || "";
  btn.classList.toggle("has-new", unseen > 0);
}

async function boot() {
  await loadEnv();
  body.innerHTML = loadingHTML;

  let data;
  try {
    data = await fetchData();
  } catch (err) {
    body.innerHTML = errorHTML(err.message);
    return;
  }

  const { services, routes } = data;
  let announcements = data.announcements ?? [];
  const serviceBySlug = new Map(services.map((s) => [s.slug, s]));
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const router = createRouter(data);

  const ann = initAnnouncements(() => announcements);
  updateBell(announcements);
  const firstPopup = announcements.filter((a) => a.popup && !wasSeen(a));
  if (firstPopup.length && !new URLSearchParams(location.search).has("nopopup")) setTimeout(() => ann.open(firstPopup), 500);
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-open-announce]");
    if (!b) return;
    const idx = announcements.findIndex((a) => String(a.id) === b.dataset.openAnnounce);
    if (idx >= 0) ann.open(announcements, idx);
  });

  const mapCtl = createMap({
    container: "map",
    onRouteClick: (id) => (location.hash = href(routeById.get(id).service, id)),
  });

  /* ---------- posisi bus (GPS) ---------- */
  const chip = $("#live-chip");
  let liveStamp = 0;
  const live = createLive(mapCtl.map, {
    routeById,
    onOpenRoute: (id) => { const r = routeById.get(id); if (r && router.get().routeId !== id) location.hash = href(r.service, id); },
    onChange: (buses) => {
      liveStamp = Date.now();
      paintChip(buses);
      paintLiveCard();
    },
  });
  function paintChip(buses = live.buses()) {
    chip.hidden = false;
    chip.classList.toggle("on", buses.length > 0);
    chip.innerHTML = buses.length
      ? `<i class="pulse"></i><b>${buses.length} bus beroperasi</b><span>· diperbarui ${ago(new Date(liveStamp).toISOString())}</span>`
      : `<span>Belum ada bus terlacak</span>`;
  }
  function paintLiveCard() {
    const slot = body.querySelector("[data-live-slot]");
    const id = router.get().routeId;
    if (slot) slot.innerHTML = id ? liveCardHTML(live.busesOf(id), ago) : "";
  }
  const params = new URLSearchParams(location.search);
  live.start(params.get("demo") === "live" ? { demoRoutes: routes } : {});
  paintChip([]);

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

    paintLiveCard();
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
    live.setFilter({ slug: state.slug, routeId: state.routeId });
    setMenu(false);
    if (!changed) return;

    body.scrollTop = 0;
    if (!isDesktop() && state.routeId && state.routeId !== lastRouteId && panel.dataset.snap === "closed") setSnap("half");
    lastRouteId = state.routeId;
    fitMap(state);
  });

  onSnap = () => fitMap(router.get());

  // Status "sedang beroperasi / berikutnya" diperbarui tiap menit tanpa menggeser peta atau scroll.
  setInterval(() => { paintChip(); }, 15_000);
  setInterval(() => {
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
