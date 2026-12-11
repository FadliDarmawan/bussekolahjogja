import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";

const N = 16384, KEYLEN = 32;
export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

export function validatePassword(pw) {
  if (typeof pw !== "string" || pw.length < 8) return "Kata sandi minimal 8 karakter";
  if (pw.length > 128) return "Kata sandi terlalu panjang";
  return "";
}

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, KEYLEN, { N });
  return `scrypt$${N}$${salt.toString("base64")}$${h.toString("base64")}`;
}

/** Selalu menghitung hash (juga saat hash kosong) agar waktu respons tidak membocorkan keberadaan akun. */
export function verifyPassword(pw, stored) {
  const [alg, n, salt, hash] = String(stored ?? "scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=").split("$");
  if (alg !== "scrypt") return false;
  const want = Buffer.from(hash, "base64");
  const got = scryptSync(String(pw), Buffer.from(salt, "base64"), want.length, { N: Number(n) });
  return !!stored && want.length === got.length && timingSafeEqual(want, got);
}
