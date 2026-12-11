import { NextResponse } from "next/server";
import { sql } from "../../../../lib/db.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Penerima GPS: POST {busId, routeId, dirId?, lng, lat, heading?, speed?}  Header: Authorization: Bearer $LIVE_INGEST_TOKEN */
export async function POST(req) {
  const token = process.env.LIVE_INGEST_TOKEN;
  if (!token || req.headers.get("authorization") !== `Bearer ${token}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => null);
  const ok = b && typeof b.busId === "string" && typeof b.routeId === "string" && Number.isFinite(b.lng) && Number.isFinite(b.lat)
    && Math.abs(b.lat) <= 90 && Math.abs(b.lng) <= 180;
  if (!ok) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  await sql`insert into bus_positions (bus_id, route_slug, direction_key, lng, lat, heading, speed_kmh, updated_at)
            values (${b.busId}, ${b.routeId}, ${b.dirId ?? null}, ${b.lng}, ${b.lat}, ${b.heading ?? null}, ${b.speed ?? null}, now())
            on conflict (bus_id) do update set route_slug = excluded.route_slug, direction_key = excluded.direction_key,
              lng = excluded.lng, lat = excluded.lat, heading = excluded.heading, speed_kmh = excluded.speed_kmh, updated_at = now()`;
  return NextResponse.json({ ok: true });
}
