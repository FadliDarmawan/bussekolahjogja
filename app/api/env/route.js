import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({ protomapsApiKey: process.env.PROTOMAPS_API_KEY || "", pmtilesUrl: process.env.PMTILES_URL || "" }, { headers: { "Cache-Control": "no-store" } });
}
