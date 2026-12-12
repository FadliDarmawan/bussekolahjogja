/**
 * Mengisi database dari data/routes.json (hasil builder KMZ).
 * Idempotent: baris yang sudah ada TIDAK ditimpa (jadwal & catatan yang sudah diedit admin aman),
 * kecuali opsi { force: true } yang menyetel ulang rute, arah, jadwal dasar, dan halte.
 */
import { readFileSync } from "node:fs";

const REGIONS = {
  sleman: "Sleman",
  gunungkidul: "Gunungkidul",
  bantul: "Bantul",
  kulonprogo: "Kulon Progo",
};

export async function seed({ sql, tx }, { force = false, quiet = false, file = "data/routes.json" } = {}) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  const log = (...a) => !quiet && console.log(...a);

  for (const [i, s] of data.services.entries()) {
    const regionName = REGIONS[s.slug] ?? s.region;
    await sql`insert into regions (slug, name) values (${s.slug}, ${regionName}) on conflict (slug) do nothing`;
    await sql`
      insert into services (slug, name, region_id, color, center_lng, center_lat, zoom, sort)
      values (${s.slug}, ${s.name}, (select id from regions where slug = ${s.slug}), ${s.color},
              ${s.center?.[0] ?? null}, ${s.center?.[1] ?? null}, ${s.zoom ?? null}, ${i})
      on conflict (slug) do update set name = excluded.name, color = excluded.color`;
  }

  let n = 0;
  for (const r of data.routes) {
    const exists = (await sql`select id from routes where slug = ${r.id}`)[0];
    if (exists && !force) {
      // lengkapi kolom yang baru ditambahkan tanpa menimpa suntingan admin
      if (r.departFrom) await sql`update routes set depart_from = ${r.departFrom} where id = ${exists.id} and depart_from is null`;
      continue;
    }
    if (exists) await sql`delete from routes where id = ${exists.id}`;

    const [row] = await sql`
      insert into routes (slug, service_id, depart_from, program, name, from_name, to_name, color, length_km, geometry_quality, note, sort)
      values (${r.id}, (select id from services where slug = ${r.service}), ${r.departFrom ?? null}, ${r.program ?? null}, ${r.name},
              ${r.from ?? null}, ${r.to ?? null}, ${r.color}, ${r.lengthKm ?? null}, ${r.geometryQuality ?? "detailed"},
              ${r.note ?? null}, ${n++})
      returning id`;

    for (const [di, d] of r.directions.entries()) {
      const [dir] = await sql`
        insert into directions (route_id, key, label, from_name, to_name, times_note, geometry, stop_names, sort)
        values (${row.id}, ${d.id}, ${d.label}, ${d.from ?? null}, ${d.to ?? null}, ${d.timesNote ?? null},
                ${JSON.stringify(d.geometry)}::jsonb, ${JSON.stringify(d.stopNames ?? null)}::jsonb, ${di})
        returning id`;
      const times = [...new Set(d.times ?? [])];
      if (times.length) {
        await tx(times.map((t) => sql`insert into departures (direction_id, time) values (${dir.id}, ${t}) on conflict do nothing`));
      }
    }
    for (const [si, s] of (r.stops ?? []).entries()) {
      await sql`insert into stops (route_id, name, lng, lat, sort) values (${row.id}, ${s.name}, ${s.lng}, ${s.lat}, ${si})`;
    }
  }
  log(`seed: ${data.routes.length} rute diproses`);
}
