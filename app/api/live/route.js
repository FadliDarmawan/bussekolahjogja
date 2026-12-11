import { NextResponse } from "next/server";
import { sql } from "../../../lib/db.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Posisi bus terakhir (maks. 10 menit). Kosong bila belum ada pelacak terpasang. */
export async function GET() {
  try {
    const rows = await sql`select bus_id, route_slug, direction_key, lng, lat, heading, speed_kmh, updated_at
                           from bus_positions where updated_at > now() - interval '10 minutes'`;
    const buses = rows.map((r) => ({ id: r.bus_id, routeId: r.route_slug, dirId: r.direction_key, lng: r.lng, lat: r.lat,
      heading: r.heading, speed: r.speed_kmh, updatedAt: new Date(r.updated_at).toISOString() }));
    return NextResponse.json({ buses, now: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ buses: [], now: new Date().toISOString() }); }
}
