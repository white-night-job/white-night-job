import { NextResponse } from "next/server";
import { getErrorMessage } from "@/lib/api-error";
import { getMapsConfigStatus } from "@/lib/geocode-address";
import { resolveJobMap } from "@/lib/job-map";
import { excludeSoftDeletedJobs } from "@/lib/job-soft-delete";
import { createSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const addressParam = searchParams.get("address")?.trim() ?? "";
  const jobId = searchParams.get("jobId")?.trim() ?? "";

  let address = addressParam;
  let mapLat: number | undefined;
  let mapLng: number | undefined;
  let mapPlaceId: string | undefined;
  let mapGeocodedAddress: string | undefined;

  try {
    if (jobId) {
      const supabase = createSupabaseAdmin();
      const { data, error } = await excludeSoftDeletedJobs(
        supabase
          .from("jobs")
          .select(
            "id, address, map_lat, map_lng, map_place_id, map_geocoded_address",
          )
          .eq("id", jobId),
      ).maybeSingle();

      if (
        error &&
        /map_lat|map_lng|map_place_id|map_geocoded_address|does not exist|column/i.test(
          getErrorMessage(error, ""),
        )
      ) {
        const fallback = await excludeSoftDeletedJobs(
          supabase.from("jobs").select("id, address").eq("id", jobId),
        ).maybeSingle();
        if (!fallback.error && fallback.data) {
          address = address || String(fallback.data.address ?? "").trim();
        }
      } else if (!error && data) {
        address = address || String(data.address ?? "").trim();
        if (typeof data.map_lat === "number") mapLat = data.map_lat;
        if (typeof data.map_lng === "number") mapLng = data.map_lng;
        mapPlaceId = data.map_place_id ?? undefined;
        mapGeocodedAddress = data.map_geocoded_address ?? undefined;
      }
    }

    if (!address) {
      return NextResponse.json({ error: "address is required" }, { status: 400 });
    }

    const result = await resolveJobMap({
      address,
      jobId: jobId || undefined,
      mapLat,
      mapLng,
      mapPlaceId,
      mapGeocodedAddress,
    });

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

    const config = getMapsConfigStatus();
    // 座標は取れたが Embed キーが無く iframe を返せない場合
    if (result.provider !== "google-embed" || !result.embedUrl) {
      return NextResponse.json(
        {
          ...result,
          error: "embed_key_missing",
          config,
        },
        {
          status: 503,
          headers: {
            "Cache-Control": "private, no-store",
          },
        },
      );
    }

    return NextResponse.json(
      {
        ...result,
        config,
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
