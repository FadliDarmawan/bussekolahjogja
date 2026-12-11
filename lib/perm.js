/** Aturan izin admin (murni, bisa diuji). Superadmin: semua. Admin: hanya kabupatennya sendiri, tidak boleh lingkup "semua". */
export const isSuper = (u) => u?.role === "superadmin";

/** regionId = kabupaten pemilik target (null untuk lingkup "all"). */
export function canScope(user, scopeType, regionId) {
  if (!user) return false;
  if (isSuper(user)) return true;
  if (scopeType === "all") return false;
  return regionId != null && regionId === user.regionId;
}

export const canManageUsers = (u) => isSuper(u);

/** "region:3" -> { type: "region", id: 3 }; "all" -> { type: "all", id: null } */
export function parseScope(v) {
  const [type, raw] = String(v ?? "").split(":");
  if (!["all", "region", "service", "route"].includes(type)) throw new Error("Lingkup tidak valid");
  if (type === "all") return { type, id: null };
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Lingkup tidak valid");
  return { type, id };
}

/** "06:00, 7.00  13:30" -> ["06:00","07:00","13:30"]; melempar bila ada jam yang tidak valid. */
export function parseTimes(text) {
  const parts = String(text ?? "").split(/[\s,;]+/).filter(Boolean);
  const out = new Set();
  for (const p of parts) {
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(p);
    if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`Jam tidak valid: "${p}". Gunakan format 06:00.`);
    out.add(`${m[1].padStart(2, "0")}:${m[2]}`);
  }
  return [...out].sort();
}

/** "2026-12-10T08:00" (WIB, dari input datetime-local) -> ISO UTC; kosong -> null */
export function wibToIso(v) {
  if (!v) return null;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}+07:00`);
  if (Number.isNaN(+d)) throw new Error("Tanggal/jam tidak valid");
  return d.toISOString();
}
export const isoToWibInput = (iso) => {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 16);
};
