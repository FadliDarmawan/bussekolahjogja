"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql, tx } from "../../lib/db.js";
import { currentUser } from "../../lib/auth.js";
import { hashPassword, verifyPassword, validatePassword, USERNAME_RE } from "../../lib/password.js";
import { parseScope, parseTimes, wibToIso, isSuper } from "../../lib/perm.js";
import { UserError, assertScope, audit, regionOfScope } from "../../lib/admin-data.js";

/** Bungkus aksi: cek login, jalankan, lalu kembali ke halaman dengan pesan sukses/galat. */
async function run(path, fn) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  let msg;
  try {
    msg = await fn(user);
  } catch (e) {
    if (!(e instanceof UserError) && !/^(Jam|Lingkup|Tanggal)/.test(e.message)) throw e;
    redirect(`${path}?err=${encodeURIComponent(e.message)}`);
  }
  revalidatePath(path);
  redirect(`${path}?ok=${encodeURIComponent(msg)}`);
}

const str = (f, k) => String(f.get(k) ?? "").trim();
const num = (f, k) => (str(f, k) === "" ? null : Number(str(f, k)));
const must = (v, msg) => { if (!v) throw new UserError(msg); return v; };
const date = (f, k) => { const v = str(f, k); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new UserError("Tanggal belum diisi"); return v; };

/* ---------------- libur ---------------- */
export async function addClosure(f) {
  return run("/admin/libur", async (user) => {
    const { type, id } = parseScope(str(f, "scope"));
    await assertScope(user, type, id);
    const start = date(f, "start"), end = str(f, "end") ? date(f, "end") : start;
    if (end < start) throw new UserError("Tanggal selesai tidak boleh sebelum tanggal mulai");
    const reason = must(str(f, "reason"), "Alasan libur wajib diisi");
    const ann = num(f, "announcement");
    const [row] = await sql`insert into closures (scope_type, scope_id, start_date, end_date, reason, announcement_id, created_by)
      values (${type}, ${id}, ${start}, ${end}, ${reason}, ${ann}, ${user.username}) returning id`;
    await audit(user, "create", "closure", row.id, { type, id, start, end, reason });
    return "Libur ditambahkan";
  });
}

export async function deleteClosure(f) {
  return run("/admin/libur", async (user) => {
    const id = num(f, "id");
    const [c] = await sql`select scope_type, scope_id from closures where id = ${id}`;
    must(c, "Data tidak ditemukan");
    await assertScope(user, c.scope_type, c.scope_id);
    await sql`delete from closures where id = ${id}`;
    await audit(user, "delete", "closure", id);
    return "Libur dihapus";
  });
}

/* ---------------- penyesuaian jadwal ---------------- */
export async function addScheduleChange(f) {
  return run("/admin/jadwal", async (user) => {
    const { type, id } = parseScope(str(f, "scope"));
    if (type !== "service" && type !== "route") throw new UserError("Pilih layanan atau rute");
    await assertScope(user, type, id);
    const mode = str(f, "mode") === "replace" ? "replace" : "shift";
    const from = date(f, "from");
    const to = str(f, "to") ? date(f, "to") : null;
    if (to && to < from) throw new UserError("Tanggal akhir tidak boleh sebelum tanggal mulai");
    const weekdays = f.getAll("weekday").map(Number).filter((n) => n >= 0 && n <= 6);
    let minutes = null, times = null;
    if (mode === "shift") {
      minutes = num(f, "minutes");
      if (!Number.isInteger(minutes) || minutes === 0 || Math.abs(minutes) > 360) throw new UserError("Menit geser harus bilangan bulat, bukan 0, maksimal ±360");
    } else {
      times = parseTimes(str(f, "times"));
      if (!times.length) throw new UserError("Isi minimal satu jam pengganti");
    }
    const dir = str(f, "direction") || null;
    const [row] = await sql`insert into schedule_changes
      (scope_type, scope_id, direction_key, valid_from, valid_to, weekdays, mode, shift_minutes, times, note, created_by)
      values (${type}, ${id}, ${dir}, ${from}, ${to}, ${weekdays.length ? weekdays : null}, ${mode}, ${minutes}, ${times}, ${str(f, "note") || null}, ${user.username})
      returning id`;
    await audit(user, "create", "schedule_change", row.id, { type, id, dir, mode, minutes, times, from, to, weekdays });
    return "Penyesuaian jadwal disimpan";
  });
}

export async function deleteScheduleChange(f) {
  return run("/admin/jadwal", async (user) => {
    const id = num(f, "id");
    const [c] = await sql`select scope_type, scope_id from schedule_changes where id = ${id}`;
    must(c, "Data tidak ditemukan");
    await assertScope(user, c.scope_type, c.scope_id);
    await sql`delete from schedule_changes where id = ${id}`;
    await audit(user, "delete", "schedule_change", id);
    return "Penyesuaian dihapus";
  });
}

/** Jadwal dasar: ganti seluruh jam sebuah arah. */
export async function saveBaseTimes(f) {
  const slug = str(f, "route");
  return run(`/admin/jadwal`, async (user) => {
    const [r] = await sql`select id from routes where slug = ${slug}`;
    must(r, "Rute tidak ditemukan");
    await assertScope(user, "route", r.id);
    const dirs = await sql`select id, key from directions where route_id = ${r.id}`;
    const queries = [];
    const changed = {};
    for (const d of dirs) {
      if (!f.has(`times_${d.key}`)) continue;
      const times = parseTimes(str(f, `times_${d.key}`));
      changed[d.key] = times;
      queries.push(sql`delete from departures where direction_id = ${d.id}`);
      for (const t of times) queries.push(sql`insert into departures (direction_id, time) values (${d.id}, ${t})`);
    }
    await tx(queries);
    await audit(user, "update", "base_schedule", r.id, changed);
    return "Jadwal dasar disimpan";
  });
}

/* ---------------- pengumuman ---------------- */
const KINDS = ["info", "libur", "perubahan", "penting"];
export async function saveAnnouncement(f) {
  return run("/admin/pengumuman", async (user) => {
    const { type, id } = parseScope(str(f, "scope"));
    await assertScope(user, type, id);
    const kind = KINDS.includes(str(f, "kind")) ? str(f, "kind") : "info";
    const layout = str(f, "layout") === "image" ? "image" : "text";
    const title = must(str(f, "title"), "Judul wajib diisi");
    if (/\[[^\]]+\]/.test(title + str(f, "body"))) throw new UserError("Masih ada teks [dalam kurung] dari templat. Lengkapi dulu sebelum dipublikasikan.");
    const imageUrl = str(f, "imageUrl");
    if (layout === "image" && !/^(https?:\/\/|\/)/i.test(imageUrl)) throw new UserError("Layout gambar memerlukan gambar (unggah atau isi URL https://…)");
    const starts = wibToIso(str(f, "startsAt")) ?? new Date().toISOString();
    const ends = wibToIso(str(f, "endsAt"));
    if (ends && ends <= starts) throw new UserError("Waktu berakhir harus setelah waktu mulai");
    const popup = f.get("popup") === "on", active = f.get("active") === "on";
    const body = str(f, "body"), alt = str(f, "imageAlt") || null;
    const editId = num(f, "id");
    if (editId) {
      const [old] = await sql`select scope_type, scope_id from announcements where id = ${editId}`;
      must(old, "Pengumuman tidak ditemukan");
      await assertScope(user, old.scope_type, old.scope_id);
      await sql`update announcements set kind=${kind}, layout=${layout}, title=${title}, body=${body},
        image_url=${layout === "image" ? imageUrl : null}, image_alt=${alt}, scope_type=${type}, scope_id=${id},
        starts_at=${starts}, ends_at=${ends}, popup=${popup}, active=${active}, updated_at=now() where id=${editId}`;
      await audit(user, "update", "announcement", editId, { title });
      return "Pengumuman diperbarui";
    }
    const [row] = await sql`insert into announcements (kind, layout, title, body, image_url, image_alt, scope_type, scope_id, starts_at, ends_at, popup, active, created_by)
      values (${kind}, ${layout}, ${title}, ${body}, ${layout === "image" ? imageUrl : null}, ${alt}, ${type}, ${id}, ${starts}, ${ends}, ${popup}, ${active}, ${user.username}) returning id`;
    await audit(user, "create", "announcement", row.id, { title });
    return "Pengumuman dipublikasikan";
  });
}

export async function deleteAnnouncement(f) {
  return run("/admin/pengumuman", async (user) => {
    const id = num(f, "id");
    const [a] = await sql`select scope_type, scope_id, title from announcements where id = ${id}`;
    must(a, "Pengumuman tidak ditemukan");
    await assertScope(user, a.scope_type, a.scope_id);
    await sql`delete from announcements where id = ${id}`;
    await audit(user, "delete", "announcement", id, { title: a.title });
    return "Pengumuman dihapus";
  });
}

export async function toggleAnnouncement(f) {
  return run("/admin/pengumuman", async (user) => {
    const id = num(f, "id");
    const [a] = await sql`select scope_type, scope_id, active from announcements where id = ${id}`;
    must(a, "Pengumuman tidak ditemukan");
    await assertScope(user, a.scope_type, a.scope_id);
    await sql`update announcements set active = ${!a.active}, updated_at = now() where id = ${id}`;
    await audit(user, "update", "announcement", id, { active: !a.active });
    return a.active ? "Pengumuman disembunyikan" : "Pengumuman ditayangkan";
  });
}

/* ---------------- rute ---------------- */
export async function saveRoute(f) {
  const slug = str(f, "route");
  return run("/admin/rute", async (user) => {
    const [r] = await sql`select id from routes where slug = ${slug}`;
    must(r, "Rute tidak ditemukan");
    await assertScope(user, "route", r.id);
    const days = f.getAll("day").map(Number).filter((n) => n >= 0 && n <= 6);
    if (!days.length) throw new UserError("Pilih minimal satu hari operasi");
    await sql`update routes set note = ${str(f, "note") || null}, active = ${f.get("active") === "on"}, operating_days = ${days} where id = ${r.id}`;
    await audit(user, "update", "route", r.id, { days, active: f.get("active") === "on" });
    return "Rute disimpan";
  });
}

/* ---------------- pengguna & akun ---------------- */
export async function saveAdminUser(f) {
  return run("/admin/pengguna", async (user) => {
    if (!isSuper(user)) throw new UserError("Hanya superadmin");
    const username = str(f, "username").toLowerCase();
    if (!USERNAME_RE.test(username)) throw new UserError("Username 3–32 karakter: huruf kecil, angka, titik, minus, garis bawah");
    const role = str(f, "role") === "superadmin" ? "superadmin" : "admin";
    const region = num(f, "region");
    if (role === "admin" && !(await regionOfScope("region", region))) throw new UserError("Admin kabupaten harus memiliki kabupaten");
    const pw = String(f.get("password") ?? "");
    const [exists] = await sql`select 1 as x from admin_users where username = ${username}`;
    if (!exists || pw) { const bad = validatePassword(pw); if (bad) throw new UserError(bad); }
    const hash = pw ? hashPassword(pw) : null;
    await sql`insert into admin_users (username, name, password_hash, role, region_id)
      values (${username}, ${str(f, "name") || null}, ${hash}, ${role}, ${role === "admin" ? region : null})
      on conflict (username) do update set role = excluded.role, region_id = excluded.region_id,
        name = coalesce(excluded.name, admin_users.name), password_hash = coalesce(excluded.password_hash, admin_users.password_hash),
        active = true, failed_logins = 0, locked_until = null`;
    await audit(user, "upsert", "admin_user", username, { role, region, passwordChanged: !!pw });
    return `Pengguna ${username} disimpan`;
  });
}

export async function setAdminActive(f) {
  return run("/admin/pengguna", async (user) => {
    if (!isSuper(user)) throw new UserError("Hanya superadmin");
    const username = str(f, "username").toLowerCase();
    if (username === user.username) throw new UserError("Anda tidak dapat menonaktifkan akun sendiri");
    const active = f.get("active") === "1";
    await sql`update admin_users set active = ${active}, failed_logins = 0, locked_until = null where username = ${username}`;
    await audit(user, active ? "activate" : "deactivate", "admin_user", username);
    return active ? "Pengguna diaktifkan" : "Pengguna dinonaktifkan";
  });
}

/** Ganti kata sandi sendiri. */
export async function changeOwnPassword(f) {
  return run("/admin/akun", async (user) => {
    const [row] = await sql`select password_hash from admin_users where username = ${user.username}`;
    if (!verifyPassword(String(f.get("current") ?? ""), row?.password_hash)) throw new UserError("Kata sandi saat ini salah");
    const next = String(f.get("next") ?? "");
    const bad = validatePassword(next);
    if (bad) throw new UserError(bad);
    if (next !== String(f.get("confirm") ?? "")) throw new UserError("Konfirmasi kata sandi tidak sama");
    await sql`update admin_users set password_hash = ${hashPassword(next)} where username = ${user.username}`;
    await audit(user, "update", "password", user.username);
    return "Kata sandi diganti";
  });
}
