import test from "node:test";
import assert from "node:assert/strict";
import { canScope, parseScope, parseTimes, wibToIso, isoToWibInput } from "../lib/perm.js";

const sup = { role: "superadmin" };
const adm = { role: "admin", regionId: 2 };

test("izin: admin hanya kabupatennya; lingkup 'all' hanya superadmin", () => {
  assert.equal(canScope(sup, "all", null), true);
  assert.equal(canScope(adm, "all", null), false);
  assert.equal(canScope(adm, "service", 2), true);
  assert.equal(canScope(adm, "route", 3), false);
  assert.equal(canScope(null, "route", 2), false);
  assert.equal(canScope(adm, "route", null), false);
});

test("parseScope menolak masukan aneh", () => {
  assert.deepEqual(parseScope("region:4"), { type: "region", id: 4 });
  assert.deepEqual(parseScope("all"), { type: "all", id: null });
  assert.throws(() => parseScope("route:abc"));
  assert.throws(() => parseScope("galaxy:1"));
  assert.throws(() => parseScope("route:-1"));
});

test("parseTimes menormalkan dan memvalidasi", () => {
  assert.deepEqual(parseTimes("7.00, 06:00\n13:30 06:00"), ["06:00", "07:00", "13:30"]);
  assert.deepEqual(parseTimes(""), []);
  assert.throws(() => parseTimes("25:00"));
  assert.throws(() => parseTimes("6:7"));
});

test("WIB <-> UTC", () => {
  assert.equal(wibToIso("2026-12-10T08:00"), "2026-12-10T01:00:00.000Z");
  assert.equal(isoToWibInput("2026-12-10T01:00:00.000Z"), "2026-12-10T08:00");
  assert.equal(wibToIso(""), null);
});
