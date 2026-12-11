import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, validatePassword, USERNAME_RE } from "../lib/password.js";

test("hash & verifikasi kata sandi", () => {
  const h = hashPassword("rahasia123");
  assert.ok(h.startsWith("scrypt$"));
  assert.equal(verifyPassword("rahasia123", h), true);
  assert.equal(verifyPassword("rahasia124", h), false);
  assert.equal(verifyPassword("apa saja", null), false);
  assert.notEqual(hashPassword("rahasia123"), h); // salt acak
});
test("aturan username & kata sandi", () => {
  assert.ok(USERNAME_RE.test("admin.bantul"));
  assert.ok(!USERNAME_RE.test("Admin Bantul"));
  assert.ok(!USERNAME_RE.test("ab"));
  assert.ok(validatePassword("pendek"));
  assert.equal(validatePassword("cukup-panjang"), "");
});
