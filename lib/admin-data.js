import { sql } from "./db.js";
import { canScope, isSuper } from "./perm.js";

/** Kabupaten pemilik sebuah lingkup. */
export async function regionOfScope(type, id) {
  if (type === "all") return null;
  if (type === "region") return (await sql`select id from regions where id = ${id}`)[0]?.id ?? null;
  if (type === "service") return (await sql`select region_id as id from services where id = ${id}`)[0]?.id ?? null;
  if (type === "route") return (await sql`select s.region_id as id from routes r join services s on s.id = r.service_id where r.id = ${id}`)[0]?.id ?? null;
  return null;
}

export class UserError extends Error {}

/** Lempar bila user tidak boleh mengubah lingkup ini. */
export async function assertScope(user, type, id) {
  const region = await regionOfScope(type, id);
  if (type !== "all" && region == null) throw new UserError("Target tidak ditemukan");
  if (!canScope(user, type, region)) throw new UserError("Anda tidak memiliki izin untuk lingkup ini");
}

/** Pilihan lingkup untuk dropdown, dibatasi sesuai peran. */
export async function scopeOptions(user, { types = ["all", "region", "service", "route"] } = {}) {
  const [regions, services, routes] = await Promise.all([
    sql`select id, name from regions order by id`,
    sql`select s.id, s.name, s.region_id, r.name as region from services s join regions r on r.id = s.region_id order by s.sort, s.id`,
    sql`select r.id, r.name, s.name as service, s.region_id from routes r join services s on s.id = r.service_id order by s.sort, r.sort, r.id`,
  ]);
  const ok = (rid) => isSuper(user) || rid === user.regionId;
  const out = [];
  if (types.includes("all") && isSuper(user)) out.push({ value: "all", label: "Semua layanan (seluruh DIY)", group: "Semua" });
  for (const r of regions) if (types.includes("region") && ok(r.id)) out.push({ value: `region:${r.id}`, label: `Kabupaten ${r.name} (semua layanan)`, group: r.name });
  for (const s of services) if (types.includes("service") && ok(s.region_id)) out.push({ value: `service:${s.id}`, label: `${s.name} · ${s.region}`, group: s.region });
  for (const r of routes) if (types.includes("route") && ok(r.region_id)) out.push({ value: `route:${r.id}`, label: `${r.name} · ${r.service}`, group: r.service });
  return out;
}

/** Filter kabupaten untuk daftar (null = semua, bagi superadmin). */
export const regionFilter = (user) => (isSuper(user) ? null : user.regionId);

export async function audit(user, action, entity, entityId, detail = null) {
  await sql`insert into audit_log (actor, action, entity, entity_id, detail)
            values (${user.username}, ${action}, ${entity}, ${entityId == null ? null : String(entityId)}, ${detail ? JSON.stringify(detail) : null}::jsonb)`;
}

/** Label lingkup untuk tampilan daftar. */
export const scopeLabelSql = (alias) => `case ${alias}.scope_type
  when 'all' then 'Semua layanan'
  when 'region' then (select 'Kab. ' || name from regions where id = ${alias}.scope_id)
  when 'service' then (select name from services where id = ${alias}.scope_id)
  when 'route' then (select name from routes where id = ${alias}.scope_id) end`;

/** Peta id layanan/rute -> kabupaten, untuk menyaring baris berdasarkan lingkupnya. */
export async function regionIndex() {
  const [svc, rts] = await Promise.all([
    sql`select id, region_id from services`,
    sql`select r.id, s.region_id from routes r join services s on s.id = r.service_id`,
  ]);
  const service = new Map(svc.map((x) => [x.id, x.region_id]));
  const route = new Map(rts.map((x) => [x.id, x.region_id]));
  const of = (type, id) => (type === "all" ? null : type === "region" ? id : type === "service" ? service.get(id) : route.get(id)) ?? null;
  return { of, visible: (user, type, id) => isSuper(user) || of(type, id) === user.regionId };
}
