import { NextResponse } from "next/server";
import { loadPublicData } from "../../../lib/public-data.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const data = await loadPublicData();
    return NextResponse.json(data, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } });
  } catch (e) {
    console.error("[api/public]", e);
    return NextResponse.json({ error: "data_unavailable" }, { status: 503 });
  }
}
