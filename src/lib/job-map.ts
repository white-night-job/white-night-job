import {
  buildGeocodeResultFromPoint,
  buildMapResultFromStoredCoords,
  geocodeAddress,
  normalizeAddressForMapCache,
  type GeocodeResult,
  type GeoPoint,
} from "@/lib/geocode-address";
import { createSupabaseAdmin } from "@/lib/supabase";
import type { Job } from "@/types/job";

export function getValidStoredMapResult(
  job: Pick<
    Job,
    "address" | "mapLat" | "mapLng" | "mapPlaceId" | "mapGeocodedAddress"
  >,
): GeocodeResult | null {
  return buildMapResultFromStoredCoords(job);
}

export async function persistJobMapCoordinates(params: {
  jobId: string;
  address: string;
  point: GeoPoint;
  placeId?: string;
}): Promise<boolean> {
  const jobId = params.jobId.trim();
  if (!jobId) return false;

  try {
    const supabase = createSupabaseAdmin();
    const { error } = await supabase
      .from("jobs")
      .update({
        map_lat: params.point.lat,
        map_lng: params.point.lng,
        map_place_id: params.placeId?.trim() || null,
        map_geocoded_address: normalizeAddressForMapCache(params.address),
        map_geocoded_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    if (error) {
      // マイグレーション前はカラム欠落があり得る — 地図表示自体は続行
      console.error("[job-map] persist failed", {
        jobId,
        message: error.message,
        code: (error as { code?: string }).code,
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error("[job-map] persist unexpected", error);
    return false;
  }
}

export async function clearJobMapCoordinates(jobId: string): Promise<void> {
  const id = jobId.trim();
  if (!id) return;
  try {
    const supabase = createSupabaseAdmin();
    await supabase
      .from("jobs")
      .update({
        map_lat: null,
        map_lng: null,
        map_place_id: null,
        map_geocoded_address: null,
        map_geocoded_at: null,
      })
      .eq("id", id);
  } catch (error) {
    console.error("[job-map] clear unexpected", error);
  }
}

/**
 * 求人詳細向け: キャッシュ優先 → なければ geocode して可能なら保存。
 */
export async function resolveJobMap(params: {
  address: string;
  jobId?: string;
  mapLat?: number;
  mapLng?: number;
  mapPlaceId?: string;
  mapGeocodedAddress?: string;
}): Promise<GeocodeResult | null> {
  const address = params.address.trim();
  if (!address) return null;

  const cached = getValidStoredMapResult({
    address,
    mapLat: params.mapLat,
    mapLng: params.mapLng,
    mapPlaceId: params.mapPlaceId,
    mapGeocodedAddress: params.mapGeocodedAddress,
  });
  if (cached) return cached;

  const hit = await geocodeAddress(address);
  if (!hit) return null;

  if (params.jobId) {
    void persistJobMapCoordinates({
      jobId: params.jobId,
      address,
      point: hit.point,
      placeId: hit.placeId,
    });
  }

  return buildGeocodeResultFromPoint(hit.point, hit.placeId);
}
