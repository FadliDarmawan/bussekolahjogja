/** Data contoh untuk pengembangan/uji (SEED_DEMO=1, hanya PGlite). Tanggal relatif terhadap hari ini. */
export async function seedDemo(db) {
  const q = (t, v = []) => db.query(t, v);
  const today = "(now() at time zone 'Asia/Jakarta')::date";
  await q(`insert into announcements (kind, layout, title, body, scope_type, popup) values
    ('libur','text','Bus SiBulan libur sampai besok','Dalam rangka kegiatan sekolah, layanan SiBulan Sleman tidak beroperasi hari ini dan besok.\n\nLayanan kembali normal lusa.', 'service', true),
    ('info','image','Pengumuman Dinas Perhubungan','Poster resmi dari Dinas Perhubungan.', 'all', true)`);
  await q(`update announcements set scope_id = (select id from services where slug = 'sleman') where scope_type = 'service'`);
  await q(`update announcements set image_url = '/demo-poster.svg', image_alt = 'Poster contoh pengumuman' where layout = 'image'`);
  await q(`insert into closures (scope_type, scope_id, start_date, end_date, reason, announcement_id)
    select 'service', (select id from services where slug='sleman'), ${today}, ${today} + 1, 'Kegiatan sekolah', (select min(id) from announcements)`);
  await q(`insert into closures (scope_type, scope_id, start_date, end_date, reason)
    select 'region', (select id from regions where slug='gunungkidul'), ${today} + 5, ${today} + 6, 'Libur semester'`);
  await q(`insert into schedule_changes (scope_type, scope_id, valid_from, valid_to, mode, shift_minutes, note)
    select 'route', (select id from routes where slug='pangas-jalur-1'), ${today}, ${today} + 14, 'shift', 30, 'Menyesuaikan jam masuk sekolah.'`);
}
