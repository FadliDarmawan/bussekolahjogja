# Bus Sekolah Hub (versi produksi, statis)

Peta rute dan jam keberangkatan bus sekolah DIY: SiBulan (Sleman), SiBONA (Gunungkidul), PANGKAS (Bantul), Transigrak (Kulon Progo).

- Situs statis (`index.html`, `css/`, `js/`, `data/routes.json`) + satu fungsi Vercel `api/env.js` untuk kunci Protomaps.
- Semua layanan **libur Sabtu dan Minggu** (zona waktu WIB): rute otomatis berlabel "Libur" dan digambar abu-abu putus-putus.
- Data rute dibangun dari KMZ: `python3 tools/build_routes.py kmz/*.kmz` → `data/routes.json`.
- Environment variable di Vercel: `PROTOMAPS_API_KEY`. Framework Preset: **Other**, tanpa build command.
- Lokal: `npx serve .` (peta memakai OSM bila tanpa kunci).
