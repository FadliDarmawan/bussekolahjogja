/**
 * Logika murni (tanpa DB) untuk status harian rute: libur, hari operasi, dan penyesuaian jadwal.
 * Semua tanggal berupa string "YYYY-MM-DD" dalam zona waktu WIB.
 */

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const SPECIFICITY = { all: 0, region: 1, service: 2, route: 3 };

export const dayName = (n) => DAYS[n];

/** Tanggal hari ini di WIB. */
export function todayWIB(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}

/** Hari dalam seminggu (0 = Minggu) dari string tanggal. */
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const sortTimes = (a) => [...new Set(a)].sort();

/** Pengumuman/libur berlaku untuk rute ini? scope: all | region | service | route */
export function scopeMatches(scopeType, scopeId, route) {
  switch (scopeType) {
    case "all": return true;
    case "region": return scopeId === route.regionId;
    case "service": return scopeId === route.serviceId;
    case "route": return scopeId === route.id;
    default: return false;
  }
}

const bySpecificity = (a, b) => (SPECIFICITY[b.scopeType] - SPECIFICITY[a.scopeType]) || (b.id - a.id);

/** Libur yang berlaku pada `date`, atau alasan tidak beroperasi di hari itu. */
export function closureFor(route, closures, date) {
  const hit = closures
    .filter((c) => scopeMatches(c.scopeType, c.scopeId, route) && c.startDate <= date && date <= c.endDate)
    .sort(bySpecificity)[0];
  if (hit) return { reason: hit.reason, from: hit.startDate, until: hit.endDate, announcementId: hit.announcementId ?? null };

  const wd = weekdayOf(date);
  if (route.operatingDays && !route.operatingDays.includes(wd)) {
    return { reason: `Tidak beroperasi hari ${DAYS[wd]}`, from: date, until: date, announcementId: null, weekly: true };
  }
  return null;
}

/** Libur terdekat yang akan mulai dalam `horizon` hari ke depan (untuk peringatan "libur mulai ..."). */
export function upcomingClosure(route, closures, date, horizon = 14) {
  const limit = addDays(date, horizon);
  const next = closures
    .filter((c) => scopeMatches(c.scopeType, c.scopeId, route) && c.startDate > date && c.startDate <= limit)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || bySpecificity(a, b))[0];
  return next ? { from: next.startDate, until: next.endDate, reason: next.reason, announcementId: next.announcementId ?? null } : null;
}

/** Jam efektif sebuah arah pada `date` (dengan penyesuaian jadwal bila ada). */
export function effectiveTimes(route, dir, changes, date) {
  const base = sortTimes(dir.baseTimes ?? []);
  const wd = weekdayOf(date);
  const hit = changes
    .filter((c) =>
      ((c.scopeType === "route" && c.scopeId === route.id) || (c.scopeType === "service" && c.scopeId === route.serviceId)) &&
      (c.directionKey == null || c.directionKey === dir.key) &&
      c.validFrom <= date && (c.validTo == null || date <= c.validTo) &&
      (c.weekdays == null || c.weekdays.length === 0 || c.weekdays.includes(wd)))
    .sort((a, b) =>
      (SPECIFICITY[b.scopeType] - SPECIFICITY[a.scopeType]) ||
      ((b.directionKey != null) - (a.directionKey != null)) ||
      (b.id - a.id))[0];

  if (!hit) return { times: base, base, change: null };

  const times = hit.mode === "replace"
    ? sortTimes(hit.times ?? [])
    : sortTimes(base.map((t) => fromMin(Math.max(0, Math.min(23 * 60 + 59, toMin(t) + (hit.shiftMinutes ?? 0))))));
  return {
    times,
    base,
    change: { id: hit.id, mode: hit.mode, minutes: hit.shiftMinutes ?? null, note: hit.note ?? null, until: hit.validTo ?? null },
  };
}

/** Pengumuman yang sedang tayang pada `now` (Date). */
export const isLive = (a, now = new Date()) =>
  a.active && new Date(a.startsAt) <= now && (a.endsAt == null || now <= new Date(a.endsAt));
