import test from "node:test";
import assert from "node:assert/strict";
import { closureFor, upcomingClosure, effectiveTimes, weekdayOf, addDays, todayWIB } from "../lib/resolve.js";

const route = { id: 1, serviceId: 10, regionId: 100, operatingDays: [1, 2, 3, 4, 5] };
const dir = { key: "berangkat", baseTimes: ["06:00", "07:00", "13:00"] };

test("tanggal WIB: lewat tengah malam UTC masih hari berikutnya", () => {
  assert.equal(todayWIB(new Date("2026-12-09T20:00:00Z")), "2026-12-10");
  assert.equal(weekdayOf("2026-12-10"), 4); // Kamis
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("libur: rute > layanan > kabupaten > semua; rentang tanggal inklusif", () => {
  const cs = [
    { id: 1, scopeType: "all", scopeId: null, startDate: "2026-11-25", endDate: "2026-11-25", reason: "Hari Guru" },
    { id: 2, scopeType: "route", scopeId: 1, startDate: "2026-11-25", endDate: "2026-11-26", reason: "Renovasi jalan" },
  ];
  assert.equal(closureFor(route, cs, "2026-11-25").reason, "Renovasi jalan");
  assert.equal(closureFor(route, cs, "2026-11-26").until, "2026-11-26");
  assert.equal(closureFor(route, cs, "2026-11-27"), null);
  assert.equal(closureFor({ ...route, id: 2 }, cs, "2026-11-25").reason, "Hari Guru");
});

test("hari operasi: Sabtu/Minggu tidak beroperasi", () => {
  const c = closureFor(route, [], "2026-12-12"); // Sabtu
  assert.match(c.reason, /Sabtu/);
  assert.equal(closureFor(route, [], "2026-12-11"), null); // Jumat
});

test("libur mendatang dalam 14 hari", () => {
  const cs = [{ id: 1, scopeType: "all", scopeId: null, startDate: "2026-12-20", endDate: "2026-12-31", reason: "Libur semester" }];
  assert.equal(upcomingClosure(route, cs, "2026-12-10").reason, "Libur semester");
  assert.equal(upcomingClosure(route, cs, "2026-11-01"), null);
});

test("geser jadwal +30 menit dan penyesuaian berulang per hari", () => {
  const ch = [{ id: 1, scopeType: "route", scopeId: 1, directionKey: null, validFrom: "2026-12-01", validTo: "2026-12-31", weekdays: null, mode: "shift", shiftMinutes: 30, times: null, note: "Ujian" }];
  const r = effectiveTimes(route, dir, ch, "2026-12-10");
  assert.deepEqual(r.times, ["06:30", "07:30", "13:30"]);
  assert.deepEqual(r.base, ["06:00", "07:00", "13:00"]);
  assert.equal(effectiveTimes(route, dir, ch, "2027-01-02").change, null);

  const fri = [{ id: 2, scopeType: "service", scopeId: 10, directionKey: "berangkat", validFrom: "2026-01-01", validTo: null, weekdays: [5], mode: "replace", shiftMinutes: null, times: ["11:00"], note: "Jumat pulang lebih awal" }];
  assert.deepEqual(effectiveTimes(route, dir, fri, "2026-12-11").times, ["11:00"]); // Jumat
  assert.deepEqual(effectiveTimes(route, dir, fri, "2026-12-10").times, dir.baseTimes); // Kamis
});

test("prioritas: rute mengalahkan layanan; arah spesifik mengalahkan semua arah", () => {
  const ch = [
    { id: 1, scopeType: "service", scopeId: 10, directionKey: null, validFrom: "2026-12-01", validTo: null, weekdays: null, mode: "shift", shiftMinutes: 60, times: null },
    { id: 2, scopeType: "route", scopeId: 1, directionKey: null, validFrom: "2026-12-01", validTo: null, weekdays: null, mode: "shift", shiftMinutes: 15, times: null },
  ];
  assert.deepEqual(effectiveTimes(route, dir, ch, "2026-12-10").times, ["06:15", "07:15", "13:15"]);
});

test("geser tidak keluar dari 00:00-23:59", () => {
  const ch = [{ id: 1, scopeType: "route", scopeId: 1, directionKey: null, validFrom: "2026-01-01", validTo: null, weekdays: null, mode: "shift", shiftMinutes: -600, times: null }];
  assert.equal(effectiveTimes(route, { key: "x", baseTimes: ["06:00"] }, ch, "2026-12-10").times[0], "00:00");
});
