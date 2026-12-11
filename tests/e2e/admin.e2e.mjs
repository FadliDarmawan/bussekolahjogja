// E2E admin. Prasyarat: server berjalan dengan
//   SEED_DEMO=0 PGLITE_DIR=memory SUPERADMIN_USERNAME=fadli SUPERADMIN_PASSWORD=rahasia123 NEXTAUTH_URL=$BASE npx next dev -p 3111
// Jalankan:  BASE=http://localhost:3111 node tests/e2e/admin.e2e.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch { ({ chromium } = createRequire("/usr/lib/node_modules/")("playwright")); }

const BASE = process.env.BASE ?? "http://localhost:3111";
const browser = await chromium.launch();
const out = process.env.SHOTS ?? "/tmp";
const errors = [];

async function login(username, password) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${username}: ${e.message}`));
  await page.goto(`${BASE}/admin/login`);
  await page.fill("#u", username); await page.fill("#p", password);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/admin$/);
  return { ctx, page };
}
const flash = async (page) => {
  await page.waitForURL(/[?&](ok|err)=/, { timeout: 20000 }).catch(() => {}); // tunggu redirect aksi server
  return (await page.locator(".flash").first().textContent({ timeout: 8000 })).trim();
};
const _unused = async (page) => (await page.locator(".flash").first().textContent({ timeout: 8000 })).trim();
const api = async () => (await fetch(`${BASE}/api/public`)).json();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

// --- tidak login -> dialihkan
{
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}/admin/libur`); await p.waitForURL(/\/admin\/login/);
  const r = await ctx.request.post(`${BASE}/api/admin/upload`, { multipart: { file: { name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") } } });
  assert.ok([307, 401].includes(r.status()) || r.url().includes("/login"), "upload tanpa login harus ditolak");
  await ctx.close();
}
// --- akun tak dikenal ditolak
{
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}/admin/login`); await p.fill("#u", "orang"); await p.fill("#p", "salahsalah"); await p.click("button[type=submit]");
  await p.waitForSelector(".flash.err"); assert.match(await p.textContent(".flash.err"), /salah/);
  assert.match(p.url(), /login/);
  await ctx.close();
}

// --- superadmin
const sup = await login("fadli", "rahasia123");
let p = sup.page;
await p.goto(`${BASE}/admin/libur`);
await p.selectOption("select[name=scope]", { label: "Kabupaten Sleman (semua layanan)" });
await p.fill("#reason", "Hari Guru Nasional");
await p.click("text=Simpan libur");
assert.match(await flash(p), /Libur ditambahkan/);
let d = await api();
assert.equal(d.routes.find((r) => r.id === "sibulan-adisutjipto-pakem").closed?.reason, "Hari Guru Nasional");
assert.equal(d.routes.find((r) => r.id === "sibona-semin").closed, null);

await p.goto(`${BASE}/admin/jadwal`);
await p.selectOption("form:has-text('Geser / ganti') select[name=scope]", { label: "PANGKAS · Bantul" });
await p.fill("input[name=minutes]", "30"); await p.fill("input[name=note]", "Ujian sekolah");
await p.click("text=Simpan penyesuaian");
assert.match(await flash(p), /disimpan/);
d = await api();
assert.deepEqual(d.routes.find((r) => r.id === "pangas-jalur-1").directions[0].times, ["06:45", "14:30"]);

// jadwal dasar
await p.goto(`${BASE}/admin/jadwal?route=pangas-jalur-1`);
await p.fill("input[name=times_berangkat]", "06:00 14:15");
await p.click("text=Simpan jadwal dasar");
assert.match(await flash(p), /Jadwal dasar disimpan/);
d = await api();
assert.deepEqual(d.routes.find((r) => r.id === "pangas-jalur-1").directions[0].baseTimes, ["06:00", "14:15"]);
// jam tidak valid ditolak
await p.goto(`${BASE}/admin/jadwal?route=pangas-jalur-1`);
await p.fill("input[name=times_berangkat]", "25:99");
await p.click("text=Simpan jadwal dasar");
assert.match(await flash(p), /Jam tidak valid/);

// pengumuman teks dari templat + pratinjau
await p.goto(`${BASE}/admin/pengumuman`);
await p.selectOption("#tpl", "libur");
await p.waitForTimeout(600);
assert.match(await p.locator(".preview").textContent(), /Bus sekolah libur pada/);
await p.fill("#title", "Libur Hari Guru 25 November");
await p.screenshot({ path: `${out}/admin-ann.png` });
await p.click("button[type=submit]:has-text(\"Publikasikan\")");
assert.match(await flash(p), /Masih ada teks/); // templat belum dilengkapi ditolak, isian tetap ada
assert.equal(await p.inputValue("#title"), "Libur Hari Guru 25 November");
await p.fill("#body", "Bus sekolah tidak beroperasi pada 25 November 2026.");
await p.click("button[type=submit]:has-text(\"Publikasikan\")");
assert.match(await flash(p), /dipublikasikan/);
// pengumuman gambar (unggah)
await p.goto(`${BASE}/admin/pengumuman`);
await p.selectOption("#tpl", "poster");
await p.setInputFiles("#img", { name: "poster.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
await p.waitForFunction(() => document.querySelector("#iu")?.value.startsWith("/uploads/"), null, { timeout: 8000 });
await p.click("button[type=submit]:has-text(\"Publikasikan\")");
assert.match(await flash(p), /dipublikasikan/);
d = await api();
assert.ok(d.announcements.some((a) => a.layout === "image" && a.imageUrl.startsWith("/uploads/")));
assert.ok(d.announcements.some((a) => a.title === "Libur Hari Guru 25 November"));

// tambah admin kabupaten Bantul
await p.goto(`${BASE}/admin/pengguna`);
await p.fill("input[name=username]", "admin.bantul"); await p.fill("input[name=password]", "bantul-aman-1");
await p.selectOption("select[name=region]", { label: "Bantul" });
await p.click("form:has-text('Tambah / ubah') >> text=Simpan");
assert.match(await flash(p), /disimpan/);
await p.screenshot({ path: `${out}/admin-users.png` });
// kunci akun setelah 5 gagal beruntun; superadmin membukanya lewat reset
{
  const ctx = await browser.newContext(); const q = await ctx.newPage();
  await q.goto(`${BASE}/admin/login`);
  for (let i = 0; i < 6; i++) { await q.fill("#u", "admin.bantul"); await q.fill("#p", "salah-" + i); await q.click("button[type=submit]"); await q.waitForTimeout(400); }
  await q.waitForFunction(() => /Terlalu banyak/.test(document.querySelector(".flash.err")?.textContent ?? ""), null, { timeout: 8000 });
  await q.fill("#u", "admin.bantul"); await q.fill("#p", "bantul-aman-1"); await q.click("button[type=submit]");
  await q.waitForTimeout(800); assert.match(q.url(), /login/, "akun terkunci harus tetap ditolak walau sandi benar");
  await ctx.close();
}
await p.goto(`${BASE}/admin/pengguna`);
await p.fill("input[name=username]", "admin.bantul"); await p.fill("input[name=password]", "bantul-baru-22");
await p.selectOption("select[name=region]", { label: "Bantul" });
await p.click("form:has-text('Tambah / ubah') >> button[type=submit]");
assert.match(await flash(p), /disimpan/);
await sup.ctx.close();

// --- admin Bantul: terbatas
const b = await login("admin.bantul", "bantul-baru-22");
p = b.page;
await p.goto(`${BASE}/admin/libur`);
const opts = await p.locator("select[name=scope] option").allTextContents();
assert.ok(opts.every((o) => !/Sleman|Gunungkidul|Kulon|Semua layanan/.test(o)), "opsi harus hanya Bantul: " + opts.join("|"));
// pemalsuan lingkup lewat DOM
await p.waitForLoadState("networkidle"); // tunggu hidrasi, supaya DOM palsu tidak ditimpa React
await p.evaluate(() => { const s = document.querySelector("select[name=scope]"); s.innerHTML = '<option value="region:1" selected>x</option>'; });
await p.fill("#reason", "Peretasan"); await p.click("text=Simpan libur");
assert.match(await flash(p), /tidak memiliki izin/);
await p.goto(`${BASE}/admin/libur`);
await p.waitForLoadState("networkidle");
await p.evaluate(() => { const s = document.querySelector("select[name=scope]"); s.innerHTML = '<option value="all" selected>x</option>'; });
await p.fill("#reason", "Peretasan 2"); await p.click("text=Simpan libur");
{ const m = await flash(p); assert.match(m, /tidak memiliki izin/, `pesan: "${m}" url: ${p.url()}`); }
// tidak boleh melihat/menghapus libur kabupaten lain
await p.goto(`${BASE}/admin/libur`);
assert.ok(!(await p.locator("table").first().textContent().catch(() => "")).includes("Hari Guru Nasional"));
// ganti kata sandi sendiri
await p.goto(`${BASE}/admin/akun`);
await p.fill("#c", "salah-salah"); await p.fill("#n", "sandi-baru-333"); await p.fill("#k", "sandi-baru-333");
await p.click("button[type=submit]"); assert.match(await flash(p), /saat ini salah/);
await p.fill("#c", "bantul-baru-22"); await p.fill("#n", "sandi-baru-333"); await p.fill("#k", "sandi-baru-333");
await p.click("button[type=submit]"); await p.waitForURL(/ok=/); assert.match(await flash(p), /diganti/);
// halaman pengguna hanya superadmin
await p.goto(`${BASE}/admin/pengguna`); await p.waitForURL(/\/admin$/);
// admin Bantul boleh libur di Bantul
await p.goto(`${BASE}/admin/libur`);
await p.fill("#reason", "Libur sekolah Bantul"); await p.click("text=Simpan libur");
assert.match(await flash(p), /ditambahkan/);
await p.screenshot({ path: `${out}/admin-bantul.png` });
await b.ctx.close();

d = await api();
assert.equal(d.routes.find((r) => r.id === "pangas-jalur-1").closed?.reason, "Libur sekolah Bantul");
console.log(errors.length ? "page errors: " + errors.join("\n") : "ADMIN E2E OK");
await browser.close();
process.exit(errors.length ? 1 : 0);
