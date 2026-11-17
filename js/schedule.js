import { CONFIG } from "./config.js";

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** "06:00" -> "06.00" (format jam Indonesia). */
export const fmtTime = (t) => t.replace(":", ".");

export const fmtWindow = (slot) =>
  slot.start === slot.end ? fmtTime(slot.start) : `${fmtTime(slot.start)} – ${fmtTime(slot.end)}`;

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

/**
 * @returns {{state: "none"|"live"|"next"|"done", slot?: object}}
 */
export function scheduleStatus(route, now = nowMinutes()) {
  const slots = route.schedule ?? [];
  if (!slots.length) return { state: "none" };

  let next = null;
  for (const slot of slots) {
    const start = toMinutes(slot.start);
    const end = toMinutes(slot.end);
    if (now >= start && now <= end) return { state: "live", slot };
    if (start > now && (!next || start < toMinutes(next.start))) next = slot;
  }
  return next ? { state: "next", slot: next } : { state: "done" };
}
