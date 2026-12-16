import { unstable_cache } from "next/cache";
import { getErrorMessage } from "@/lib/api-error";
import { rowToJob } from "@/lib/job-db";
import { encodeMapCacheMeta } from "@/lib/geocode-address";
import {
  getValidStoredMapResult,
  isStoredMapUnresolved,
  resolveJobMap,
} from "@/lib/job-map";
import { excludeSoftDeletedJobs } from "@/lib/job-soft-delete";
import { createSupabaseAdmin } from "@/lib/supabase";
import type { Job } from "@/types/job";

const PUBLIC_JOB_DETAIL_COLUMNS_BASE = [
  "id",
  "shop_name",
  "area",
  "district",
  "job_type",
  "title",
  "salary",
  "work_hours",
  "business_hours",
  "age_group",
  "customer_personality_level",
  "customer_age_level",
  "customer_regular_level",
  "introduction_text",
  "description_text",
  "description",
  "cast_voices",
  "faqs",
  "store_images",
  "requirements",
  "benefits",
  "other_benefits",
  "regular_hourly_pay",
  "trial_hourly_pay",
  "back_pay_details",
  "salary_payment_method",
  "min_work_days",
  "costume_uniform",
  "trial_visit_available",
  "trial_visit_notes",
  "is_verified",
  "image_url",
  "recruiter_name",
  "recruiter_title",
  "recruiter_image",
  "recruiter_message",
  "manager_comment",
  "phone",
  "address",
  "map_lat",
  "map_lng",
  "map_place_id",
  "map_geocoded_address",
  "access",
  "x_url",
  "instagram_url",
  "tiktok_url",
  "youtube_url",
  "website_url",
  "line_url",
  "posted_at",
  "created_at",
  "open_date",
  "pickup_enabled",
  "listing_priority",
  "plan",
].join(", ");

/** Prefer full columns when migration is applied; fall back if columns are missing. */
export const PUBLIC_JOB_DETAIL_COLUMNS = [
  PUBLIC_JOB_DETAIL_COLUMNS_BASE,
  "employment_type",
  "transportation_allowance",
  "work_days",
  "holidays",
  "job_duties",
  "map_lat",
  "map_lng",
  "map_place_id",
  "map_geocoded_address",
].join(", ");

function isMissingOptionalColumnError(message: string | undefined): boolean {
  if (!message) return false;
  return /employment_type|transportation_allowance|work_days|holidays|job_duties|map_lat|map_lng|map_place_id|map_geocoded_address|does not exist|column/i.test(
    message,
  );
}

async function fetchPublishedJobDetailUncached(id: string): Promise<Job | null> {
  const startedAt = Date.now();
  try {
    const supabase = createSupabaseAdmin();
    let { data, error } = await excludeSoftDeletedJobs(
      supabase
        .from("jobs")
        .select(PUBLIC_JOB_DETAIL_COLUMNS)
        .eq("id", id)
        .eq("published", true),
    ).maybeSingle();

    if (error && isMissingOptionalColumnError(getErrorMessage(error, ""))) {
      const fallback = await excludeSoftDeletedJobs(
        supabase
          .from("jobs")
          .select(PUBLIC_JOB_DETAIL_COLUMNS_BASE)
          .eq("id", id)
          .eq("published", true),
      ).maybeSingle();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      console.error("[job-detail] supabase select failed", {
        jobId: id,
        code: (error as { code?: string }).code,
        message: getErrorMessage(error, "unknown supabase error"),
        ms: Date.now() - startedAt,
      });
      return null;
    }
    if (!data) return null;

    if (process.env.NODE_ENV === "development") {
      console.info("[job-detail] db fetch", {
        jobId: id,
        ms: Date.now() - startedAt,
      });
    }

    const job = rowToJob(data as unknown as Parameters<typeof rowToJob>[0]);

    // 確定済みの座標が無い店舗: 初回表示時に住所から判定して保存（以降は再取得しない）。
    // 旧方式で自動保存された座標（判定方式の記録なし）は信用せず再判定する。
    if (
      job.address?.trim() &&
      !getValidStoredMapResult(job) &&
      !isStoredMapUnresolved(job)
    ) {
      try {
        const map = await resolveJobMap({
          address: job.address,
          jobId: job.id,
          mapLat: job.mapLat,
          mapLng: job.mapLng,
          mapPlaceId: job.mapPlaceId,
          mapGeocodedAddress: job.mapGeocodedAddress,
        });
        if (map && map.accuracy) {
          job.mapLat = map.lat;
          job.mapLng = map.lng;
          job.mapPlaceId = encodeMapCacheMeta({
            accuracy: map.accuracy,
            placeId: map.placeId,
          });
          job.mapGeocodedAddress = job.address.trim().replace(/[\s　]+/g, " ");
        } else {
          job.mapLat = undefined;
          job.mapLng = undefined;
        }
      } catch (mapError) {
        console.error("[job-detail] map resolve failed", {
          jobId: id,
          message: getErrorMessage(mapError, "unknown error"),
        });
      }
    }

    return job;
  } catch (error) {
    console.error("[job-detail] unexpected fetch failure", {
      jobId: id,
      message: getErrorMessage(error, "unknown error"),
      ms: Date.now() - startedAt,
    });
    return null;
  }
}

/** Short-lived cache per job id (revalidated on admin/shop update via tag). */
export async function getPublishedJobDetail(id: string): Promise<Job | null> {
  const safeId = String(id ?? "").trim();
  if (!safeId) return null;

  return unstable_cache(
    () => fetchPublishedJobDetailUncached(safeId),
    ["job-detail", safeId],
    {
      revalidate: 60,
      tags: [`job-detail:${safeId}`],
    },
  )();
}
