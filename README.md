# Bus Sekolah Hub
Aplikasi Terintegrasi Bus Sekolah Jogja — by Fadli Darmawan

Web peta rute dan jam berangkat bus sekolah DIY: SiBulan (Sleman), SiBONA (Gunungkidul), PANGAS (Bantul), Bus Sekolahku (Kulon Progo).
Statis murni (HTML + ES modules), bisa langsung di-deploy ke Vercel / Netlify / GitHub Pages.

## Struktur

```
index.html            kerangka halaman
css/app.css           semua gaya (token di :root)
js/config.js          SATU-SATUNYA tempat pengaturan (basemap, zona waktu, kamera)
js/main.js            perakit: memuat data, router, peta, bottom sheet
js/router.js          hash router  #/  #/sleman  #/sleman/<id-rute>/<arah>
js/map.js             MapLibre + Protomaps, layer rute (casing, garis, panah, halte)
js/schedule.js        logika jam (WIB), status "beroperasi / berikutnya"
js/ui.js              template HTML murni (tanpa akses DOM)
data/manual.json      layanan + rute yang diisi manual (Sleman, Bantul, ...)
data/routes.json      HASIL BUILD, jangan diedit tangan
tools/build_routes.py KMZ + manual.json -> routes.json
kmz/                  file sumber KMZ (SiBONA)
```

## Basemap Protomaps

Isi salah satu di `js/config.js`:

- `protomapsApiKey`: pakai API Protomaps, atau
- `pmtilesUrl`: `"/tiles/diy.pmtiles"`. Ekstrak area DIY saja (beberapa MB):

```bash
pmtiles extract https://build.protomaps.com/YYYYMMDD.pmtiles public/tiles/diy.pmtiles \
  --bbox=110.0,-8.25,110.9,-7.5
```

Jika keduanya kosong, peta memakai tile OSM sementara (hanya untuk pengembangan).

## Menambah / memperbarui data

- Rute dari KMZ (nama file `Asal_-_Wonosari.kmz`, berisi dua jalur pergi dan pulang):
  `python tools/build_routes.py kmz/*.kmz`
- Rute manual atau jadwal: edit `data/manual.json` lalu jalankan perintah di atas.
  Isi `schedule` dengan `{ "label": "Berangkat sekolah", "start": "06:00", "end": "07:00" }`.
  Daftar `schedule` kosong menampilkan "Jam keberangkatan belum tersedia".
- `geometryQuality: "approx"` memberi label "Jalur indikatif" di UI.

## Menjalankan lokal

```bash
python3 -m http.server 8000   # buka http://localhost:8000
```

Wajib lewat server (bukan file://) karena memakai ES modules dan fetch.


## Sumber data KMZ

| Layanan | Berkas di `kmz/` | Perlakuan |
|---|---|---|
| SiBulan (Sleman) | `sleman-sibulan.kmz` | Tiap garis pergi-pulang dipecah di titik terjauh → arah **Berangkat** & **Pulang** |
| SiBONA (Gunungkidul) | `<Asal>_-_Wonosari.kmz` | Dua garis → `ke-wonosari` / `dari-wonosari` |
| PANGAS (Bantul) | `bantul-jalur-1.kmz` + `bantul-halte.kmz` | Dipecah Berangkat / Pulang; halte kembar digabung |
| Bus Sekolahku (Kulon Progo) | `kulonprogo-rute-b.kmz` + `kulonprogo-halte.kmz` | Loop. Rute A = Rute B dibalik. Arah jarum jam ditentukan otomatis (luas bertanda); Rute B ternyata **berlawanan** jarum jam |

Jalankan ulang: `python tools/build_routes.py kmz/*.kmz`


## Deploy di Vercel (kunci Protomaps lewat Environment Variable)

1. Vercel > Project > Settings > Environment Variables: tambahkan `PROTOMAPS_API_KEY` (lihat `.env.example`).
2. `vercel.json` sudah mengatur Build Command `npm run build` dan Output `dist`.
3. Redeploy. Build menulis `dist/js/env.js` dari variabel tersebut.

Catatan: ini situs statis, jadi kunci tetap terlihat di browser. Batasi kunci ke domain Vercel kamu di dashboard Protomaps.


## Jadwal keberangkatan

Jadwal ada di `tools/build_routes.py` (bagian `SCHEDULE` dan `SIBONA_PAGI`), terpisah dari geometri. Tiap arah rute punya
`from` (terminal tempat bus berangkat), `to`, dan `times`. `times` kosong = tidak ada keberangkatan dari titik itu
(contoh: PANGKAS tidak berangkat dari Pajangan). Setelah mengubah jadwal: `python tools/build_routes.py kmz/*_-_Wonosari.kmz`.
