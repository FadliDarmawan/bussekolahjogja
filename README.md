# Bus Sekolah Hub

Situs terpadu bus sekolah DIY (peta, jadwal, libur, pengumuman, posisi bus) + panel admin per kabupaten.

## Arsitektur
- **Situs publik**: HTML/JS murni di `public/` (MapLibre + Protomaps), dilayani di `/`. Data dari `GET /api/public` (cache 30 dtk); jika gagal memakai snapshot `public/data/routes.json`.
- **Admin**: Next.js 14 (App Router) di `/admin`, login username + kata sandi (NextAuth v4, hash scrypt, terkunci 10 menit setelah 5 kali salah), server actions dengan pemeriksaan izin per aksi, riwayat perubahan.
- **Database**: Postgres. Produksi = Neon (`DATABASE_URL`); lokal = PGlite (tanpa instalasi). SQL mentah, skema di `db/schema.sql`.
- **Posisi bus**: `GET /api/live` (dibaca peta) dan `POST /api/live/ingest` (diisi perangkat GPS).

## Menjalankan lokal
```bash
npm install
cp .env.example .env.local        # isi seperlunya
SUPERADMIN_USERNAME=admin SUPERADMIN_PASSWORD=ganti-ini-123 SEED_DEMO=1 npm run dev
```
Buka http://localhost:3000 (tambah `?demo=live` untuk bus simulasi). Admin: `/admin`, masuk dengan username/kata sandi superadmin di atas (akun dibuat otomatis saat login pertama).

## Deploy (Vercel + Neon)
1. Buat database Neon, salin connection string ke `DATABASE_URL`.
2. Isi variabel lingkungan sesuai `.env.example`. `SUPERADMIN_USERNAME`/`SUPERADMIN_PASSWORD` hanya dipakai untuk membuat superadmin pertama; setelah itu ganti kata sandi di **Akun saya** dan hapus `SUPERADMIN_PASSWORD` dari Vercel.
3. Deploy. Tabel dibuat dan data rute diisi dari `data/routes.json`: jalankan sekali `DATABASE_URL=... npm run db:seed` (menerapkan skema + mengisi rute).
4. Masuk ke `/admin` dengan akun superadmin, buat akun admin tiap kabupaten di **Pengguna** (username + kata sandi awal; reset = isi ulang kata sandi untuk username yang sama).

## Peran
- **Superadmin**: semua kabupaten/layanan, lingkup "semua layanan", kelola pengguna.
- **Admin kabupaten**: hanya rute/layanan di kabupatennya; tidak bisa lingkup "semua". Dicek di server pada setiap aksi, peran dibaca ulang dari DB tiap permintaan.

## Cara kerja libur & jadwal
- **Libur**: lingkup semua/kabupaten/layanan/rute + rentang tanggal (WIB). Yang paling spesifik menang. Hari operasi rute (default 7 hari) juga bisa diatur.
- **Jadwal dasar**: jam per arah. **Penyesuaian**: geser ± menit atau ganti jam, dengan rentang tanggal & hari tertentu (mis. Jumat). Rute > layanan, arah spesifik > semua arah, terbaru menang; tidak ditumpuk.
- Perubahan tampil di publik dalam ≤ 30 detik (cache).

## Pelacakan GPS
```bash
curl -X POST https://DOMAIN/api/live/ingest -H "Authorization: Bearer $LIVE_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"busId":"SB-01","routeId":"sibulan-adisutjipto-pakem","dirId":"berangkat","lng":110.41,"lat":-7.70,"heading":90,"speed":28}'
```
`routeId`/`dirId` = id di data rute. Posisi > 2 menit tampak abu-abu, > 10 menit hilang.

## Pengujian
`npm test` (logika libur/jadwal, izin, data publik). E2E admin: lihat komentar di `tests/e2e/admin.e2e.mjs`.

## Data rute
`python3 tools/build_routes.py` mengubah KMZ di `kmz/` menjadi `data/routes.json`; `npm run db:seed:force` memuat ulang ke DB (jadwal/ rute dari admin akan tertimpa).
