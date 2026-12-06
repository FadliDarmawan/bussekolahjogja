import { CONFIG } from "./config.js";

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

/** Setiap jadwal berisi jam berangkat tunggal: {label, times: ["06:00", ...]}. */
const JUST_LEFT_MIN = 10; // sampai 10 menit setelah jam berangkat dianggap "baru berangkat"

/**
 * @returns {{state: "none"|"live"|"next"|"done", slot?: object, time?: string}}
 */
export function scheduleStatus(route, now = nowMinutes()) {
  const deps = (route.schedule ?? []).flatMap((slot) => (slot.times ?? []).map((time) => ({ slot, time, m: toMinutes(time) })));
  if (!deps.length) return { state: "none" };

  const live = deps.find((d) => now >= d.m && now <= d.m + JUST_LEFT_MIN);
  if (live) return { state: "live", slot: live.slot, time: live.time };
  const next = deps.filter((d) => d.m > now).sort((a, b) => a.m - b.m)[0];
  return next ? { state: "next", slot: next.slot, time: next.time } : { state: "done" };
}
