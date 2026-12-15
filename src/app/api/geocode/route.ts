import { NextResponse } from "next/server";
import { geocodeAddress } from "@/lib/geocode-address";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = searchParams.get("address")?.trim() ?? "";
  if (!address) {
    return NextResponse.json({ error: "address is required" }, { status: 400 });
  }

  const point = await geocodeAddress(address);
  if (!point) {
    return NextResponse.json({ error: "geocode_failed" }, { status: 404 });
  }

  return NextResponse.json(point, {
    headers: {
      "Cache-Control": "public, s-maxage=2592000, stale-while-revalidate=86400",
    },
  });
}
