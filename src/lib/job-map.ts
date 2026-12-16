import {
  buildGeocodeResultFromPoint,
  buildMapResultFromStoredCoords,
  encodeMapCacheMeta,
  geocodeAddressDetailed,
  isMapUnresolvedCached,
  normalizeAddressForMapCache,
  type GeocodeResult,
  type GeoPoint,
  type MapAccuracy,
} from "@/lib/geocode-address";
import { createSupabaseAdmin } from "@/lib/supabase";
import type { Job } from "@/types/job";

/** 判定方式の記録がある（確定済みの）保存座標のみ返す */
export function getValidStoredMapResult(
  job: Pick<
    Job,
    "address" | "mapLat" | "mapLng" | "mapPlaceId" | "mapGeocodedAddress"
  >,
): GeocodeResult | null {
  return buildMapResultFromStoredCoords(job);
}

/** 同じ住所で「確定できなかった」と判定済みか（再検索しない） */
export function isStoredMapUnresolved(
  job: Pick<Job, "address" | "mapPlaceId" | "mapGeocodedAddress">,
): boolean {
  return isMapUnresolvedCached(job);
}

/**
 * 確定できた座標を保存する。
 * 既存カラムのみ使用（map_place_id に判定方式と精度を記録）。DB構造は変更しない。
 */
export async function persistJobMapCoordinates(params: {
  jobId: string;
  address: string;
  point: GeoPoint;
  accuracy: MapAccuracy;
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
        map_place_id: encodeMapCacheMeta({
          accuracy: params.accuracy,
          placeId: params.placeId,
        }),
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

/**
 * 「この住所は正確な位置を確定できなかった」ことを記録する。
 * 座標は残さず（ピンを出さない）、同じ住所では再検索しない。
 */
export async function persistJobMapUnresolved(params: {
  jobId: string;
  address: string;
}): Promise<void> {
  const jobId = params.jobId.trim();
  if (!jobId) return;
  try {
    const supabase = createSupabaseAdmin();
    const { error } = await supabase
      .from("jobs")
      .update({
        map_lat: null,
        map_lng: null,
        map_place_id: encodeMapCacheMeta(null),
        map_geocoded_address: normalizeAddressForMapCache(params.address),
        map_geocoded_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    if (error) {
      console.error("[job-map] persist unresolved failed", {
        jobId,
        message: error.message,
      });
    }
  } catch (error) {
    console.error("[job-map] persist unresolved unexpected", error);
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
 * 求人詳細向け: 確定済みの保存座標を優先 → なければ住所から判定して保存。
 * 正確な位置を確定できない場合は null（ピンを出さない）。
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

  if (
    isStoredMapUnresolved({
      address,
      mapPlaceId: params.mapPlaceId,
      mapGeocodedAddress: params.mapGeocodedAddress,
    })
  ) {
    return null;
  }

  const outcome = await geocodeAddressDetailed(address);

  if (outcome.status === "ok") {
    if (params.jobId) {
      await persistJobMapCoordinates({
        jobId: params.jobId,
        address,
        point: outcome.point,
        accuracy: outcome.accuracy,
        placeId: outcome.placeId,
      });
    }
    return buildGeocodeResultFromPoint(
      outcome.point,
      outcome.placeId,
      outcome.accuracy,
    );
  }

  if (outcome.status === "unresolved" && params.jobId) {
    console.warn("[job-map] unresolved", {
      jobId: params.jobId,
      address,
      reason: outcome.reason,
    });
    await persistJobMapUnresolved({ jobId: params.jobId, address });
  }
  return null;
}
