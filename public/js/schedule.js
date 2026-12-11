import { CONFIG } from "./config.js";

/**
 * Jadwal tersimpan per ARAH rute: direction = { from, to, times: ["06:00", ...], timesNote? }.
 * `from` = terminal tempat bus berangkat pada arah itu.
 */
const JUST_LEFT_MIN = 10; // sampai 10 menit setelah jam berangkat dianggap "baru berangkat"

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** "06:00" -> "06.00" (format jam Indonesia). */
export const fmtTime = (t) => t.replace(":", ".");

/** Menit sejak 00:00 di zona waktu WIB. */
export function nowMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CONFIG.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return get("hour") * 60 + get("minute");
}

/** Semua keberangkatan sebuah rute, jam kembar (dua ujung bersamaan) digabung. */
export function departures(route) {
  const byTime = new Map();
  for (const dir of route.directions) {
    for (const time of dir.times ?? []) {
      const e = byTime.get(time) ?? { time, m: toMinutes(time), dirs: [] };
      e.dirs.push(dir);
      byTime.set(time, e);
    }
  }
  return [...byTime.values()].sort((a, b) => a.m - b.m);
}

/**
 * Keberangkatan terdekat untuk kartu daftar.
 * @returns {{state: "none"|"live"|"next"|"done", time?: string, froms?: string[]}}
 */
export function scheduleStatus(route, now = nowMinutes()) {
  const deps = departures(route);
  if (!deps.length) return { state: "none" };
  const pick = (d) => ({ time: d.time, froms: [...new Set(d.dirs.map((x) => x.from))] });
  const live = deps.find((d) => now >= d.m && now <= d.m + JUST_LEFT_MIN);
  if (live) return { state: "live", ...pick(live) };
  const next = deps.find((d) => d.m > now);
  return next ? { state: "next", ...pick(next) } : { state: "done" };
}

/**
 * Status untuk satu arah. Bila keberangkatan arah ini sudah habis, `later` memberi
 * keberangkatan berikutnya di arah lain (mis. 14:00 dari Wonosari).
 */
export function directionStatus(route, dir, now = nowMinutes()) {
  const own = [...(dir.times ?? [])].sort().map((time) => ({ time, m: toMinutes(time) }));
  if (!own.length) return { state: "none" };
  const live = own.find((d) => now >= d.m && now <= d.m + JUST_LEFT_MIN);
  if (live) return { state: "live", time: live.time };
  const next = own.find((d) => d.m > now);
  if (next) return { state: "next", time: next.time };
  const other = departures(route).find((d) => d.m > now);
  return other ? { state: "done", later: { time: other.time, dir: other.dirs[0] } } : { state: "done" };
}
