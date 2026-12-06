// Build statis untuk Vercel: salin situs ke dist/ dan tulis dist/js/env.js dari Environment Variables.
//   PROTOMAPS_API_KEY  -> kunci API Protomaps (gaya terhosting v5)
//   PMTILES_URL        -> (opsional) URL file PMTiles sendiri, dipakai bila kunci kosong
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const key = (process.env.PROTOMAPS_API_KEY || "").trim();
const pmtiles = (process.env.PMTILES_URL || "").trim();

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
for (const item of ["index.html", "css", "js", "data"]) cpSync(item, `dist/${item}`, { recursive: true });

writeFileSync(
  "dist/js/env.js",
  `export const ENV = ${JSON.stringify({ protomapsApiKey: key, pmtilesUrl: pmtiles })};\n`
);

if (key) console.log("PROTOMAPS_API_KEY terbaca -> basemap Protomaps.");
else if (pmtiles) console.log("PMTILES_URL terbaca -> basemap PMTiles.");
else console.warn("PERINGATAN: PROTOMAPS_API_KEY belum diisi -> peta memakai OSM sementara.");
