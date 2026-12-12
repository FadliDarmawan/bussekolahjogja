/**
 * Data publik: dibaca dari DB lalu dirakit menjadi JSON yang dipakai situs peta.
 * Bentuknya sengaja kompatibel dengan data/routes.json (snapshot statis).
 */
import { sql } from "./db.js";
import { closureFor, upcomingClosure, effectiveTimes, todayWIB, isLive } from "./resolve.js";

const dateStr = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export async function loadRaw() {
  const [regions, services, routes, directions, departures, stops, closures, changes, announcements] = await Promise.all([
    sql`select id, slug, name from regions order by id`,
    sql`select s.*, r.name as region_name from services s join regions r on r.id = s.region_id order by s.sort, s.id`,
    sql`select * from routes where active order by sort, id`,
    sql`select * from directions order by route_id, sort, id`,
    sql`select direction_id, time from departures order by time`,
    sql`select * from stops order by route_id, sort, id`,
    sql`select * from closures where end_date >= (now() at time zone 'Asia/Jakarta')::date - 1`,
    sql`select * from schedule_changes where valid_to is null or valid_to >= (now() at time zone 'Asia/Jakarta')::date - 1`,
    sql`select a.*, case a.scope_type when 'region' then (select name from regions where id = a.scope_id)
                                      when 'service' then (select name from services where id = a.scope_id)
                                      when 'route' then (select name from routes where id = a.scope_id) end as scope_label
        from announcements a where active and (ends_at is null or ends_at >= now()) order by starts_at desc`,
  ]);
  return { regions, services, routes, directions, departures, stops, closures, changes, announcements };
}

export function assemble(raw, now = new Date()) {
  const today = todayWIB(now);
  const svcById = new Map(raw.services.map((s) => [s.id, s]));

  const closures = raw.closures.map((c) => ({
    id: c.id, scopeType: c.scope_type, scopeId: c.scope_id, startDate: dateStr(c.start_date),
    endDate: dateStr(c.end_date), reason: c.reason, announcementId: c.announcement_id,
  }));
  const changes = raw.changes.map((c) => ({
    id: c.id, scopeType: c.scope_type, scopeId: c.scope_id, directionKey: c.direction_key,
    validFrom: dateStr(c.valid_from), validTo: c.valid_to ? dateStr(c.valid_to) : null,
    weekdays: c.weekdays, mode: c.mode, shiftMinutes: c.shift_minutes, times: c.times, note: c.note,
  }));

  const depsByDir = new Map();
  for (const d of raw.departures) (depsByDir.get(d.direction_id) ?? depsByDir.set(d.direction_id, []).get(d.direction_id)).push(d.time);

  const routes = raw.routes.map((r) => {
    const svc = svcById.get(r.service_id);
    const ctx = { id: r.id, serviceId: r.service_id, regionId: svc.region_id, operatingDays: r.operating_days };
    const closed = closureFor(ctx, closures, today);
    return {
      id: r.slug, service: svc.slug, program: r.program ?? undefined, departFrom: r.depart_from ?? undefined, name: r.name,
      from: r.from_name, to: r.to_name, color: r.color,
      lengthKm: r.length_km == null ? null : Number(r.length_km), geometryQuality: r.geometry_quality, note: r.note,
      closed, upcomingClosure: closed ? null : upcomingClosure(ctx, closures, today),
      directions: raw.directions.filter((d) => d.route_id === r.id).map((d) => {
        const eff = effectiveTimes(ctx, { key: d.key, baseTimes: depsByDir.get(d.id) ?? [] }, changes, today);
        return {
          id: d.key, label: d.label, from: d.from_name, to: d.to_name, times: eff.times,
          baseTimes: eff.change ? eff.base : undefined, change: eff.change ?? undefined,
          timesNote: d.times_note ?? undefined, geometry: d.geometry, stopNames: d.stop_names ?? undefined,
        };
      }),
      stops: raw.stops.filter((s) => s.route_id === r.id).map((s) => ({ name: s.name, lng: s.lng, lat: s.lat })),
    };
  });

  return {
    generatedAt: now.toISOString(), today,
    services: raw.services.map((s) => ({
      slug: s.slug, name: s.name, region: s.region_name, color: s.color,
      center: s.center_lng == null ? undefined : [s.center_lng, s.center_lat], zoom: s.zoom ?? undefined,
    })),
    routes,
    announcements: raw.announcements.filter((a) => isLive(
      { active: a.active, startsAt: a.starts_at, endsAt: a.ends_at }, now)).map((a) => ({
      id: a.id, kind: a.kind, layout: a.layout, title: a.title, body: a.body ?? "",
      imageUrl: a.image_url ?? undefined, imageAlt: a.image_alt ?? undefined, popup: a.popup,
      scopeLabel: a.scope_label ?? undefined, startsAt: a.starts_at, endsAt: a.ends_at,
      updatedAt: a.updated_at,
    })),
  };
}

export async function loadPublicData(now) {
  const raw = await loadRaw();
  return assemble(raw, now ?? new Date()); // waktu diambil SETELAH query agar pengumuman yang baru dibuat langsung tayang
}
