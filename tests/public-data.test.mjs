import test from "node:test";
import assert from "node:assert/strict";
process.env.PGLITE_DIR = "memory";
const { sql } = await import("../lib/db.js");
const { loadPublicData } = await import("../lib/public-data.js");

test("data publik dari DB: 14 rute dengan jadwal dasar", async () => {
  const d = await loadPublicData(new Date("2026-12-10T03:00:00Z")); // Kamis
  assert.equal(d.routes.length, 14);
  const sib = d.routes.find((r) => r.id === "sibulan-adisutjipto-pakem");
  assert.deepEqual(sib.directions[0].times, ["06:00", "07:00", "13:00", "14:00", "15:00", "15:30"]);
  assert.equal(sib.closed, null);
  assert.equal(sib.departFrom, "Pakem dan Adisutjipto"); // keberangkatan dari dua ujung ikut terbawa
});

test("libur nasional + geser jadwal tercermin di API publik", async () => {
  // Tanggal relatif ke hari ini (WIB), karena query memfilter libur yang sudah lama lewat.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  await sql`insert into closures (scope_type, scope_id, start_date, end_date, reason)
            values ('region', (select id from regions where slug = 'sleman'), ${today}, ${today}, 'Hari Guru')`;
  await sql`insert into schedule_changes (scope_type, scope_id, valid_from, mode, shift_minutes, note)
            values ('route', (select id from routes where slug = 'pangas-jalur-1'), ${today}, 'shift', 30, 'Ujian')`;
  const d = await loadPublicData();
  const sib = d.routes.find((r) => r.id === "sibulan-adisutjipto-pakem");
  assert.equal(sib.closed.reason, "Hari Guru");
  assert.equal(d.routes.find((r) => r.id === "sibona-semin").closed, null); // kabupaten lain tidak terdampak
  const bantul = d.routes.find((r) => r.id === "pangas-jalur-1");
  assert.deepEqual(bantul.directions[0].times, ["06:45", "14:30"]);
  assert.deepEqual(bantul.directions[0].baseTimes, ["06:15", "14:00"]);
  assert.equal(bantul.directions[0].change.note, "Ujian");
});
