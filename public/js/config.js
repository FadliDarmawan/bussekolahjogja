import { ENV } from "./env.js";

/**
 * Konfigurasi tunggal untuk seluruh aplikasi.
 * Ubah di sini, jangan di modul lain.
 */
export const CONFIG = {
  dataUrl: "/api/public", // data hidup dari database
  fallbackDataUrl: "data/routes.json", // snapshot statis bila API tidak tersedia
  timezone: "Asia/Jakarta",

  /* ---- Basemap Protomaps (pilih salah satu) ----
   * 1) API Protomaps:  protomapsApiKey: "xxxx"  (memakai gaya terhosting styles/v5, seperti proyek Semarang)
   * 2) File PMTiles:   pmtilesUrl: "/tiles/diy.pmtiles"   (harus mendukung HTTP range request)
   * Jika keduanya kosong, peta memakai tile raster OSM sebagai cadangan sementara.
   */
  protomapsApiKey: ENV.protomapsApiKey, // dari env PROTOMAPS_API_KEY (lihat tools/inject-env.mjs)
  pmtilesUrl: ENV.pmtilesUrl, // dari env PMTILES_URL (opsional)
  theme: "light",
  lang: "id",
  glyphs: "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf",
  sprite: "https://protomaps.github.io/basemaps-assets/sprites/v4/light",
  labelFont: ["Noto Sans Medium"],

  home: { center: [110.42, -7.88], zoom: 9.2 },
  maxFitZoom: 14,
};
