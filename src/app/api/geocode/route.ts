import { NextResponse } from "next/server";
import {
  getMapsConfigStatus,
  resolveJobMapUrls,
} from "@/lib/geocode-address";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = searchParams.get("address")?.trim() ?? "";
  if (!address) {
    return NextResponse.json({ error: "address is required" }, { status: 400 });
  }

  try {
    const result = await resolveJobMapUrls(address);
    if (!result) {
      return NextResponse.json(
        {
          error: "geocode_failed",
          address,
          config: getMapsConfigStatus(),
        },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        ...result,
        config: getMapsConfigStatus(),
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    console.error("[geocode]", error);
    return NextResponse.json(
      {
        error: "geocode_error",
        config: getMapsConfigStatus(),
      },
      { status: 500 },
    );
  }
}
