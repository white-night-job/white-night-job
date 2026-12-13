import { randomBytes } from "crypto";
import type { GirlReview } from "@/types/girl-review";
import type { Job } from "@/types/job";
import { SITE_URL } from "@/lib/site";
import { createSupabaseAdmin } from "@/lib/supabase";

export const DRAFT_PREVIEW_SHARE_TTL_DAYS = 7;
export const DRAFT_PREVIEW_SHARE_PATH_PREFIX = "/preview/share";

export type DraftPreviewShareSnapshot = {
  job: Job;
  girlReviews: GirlReview[];
};

export type DraftPreviewShareRecord = {
  id: string;
  token: string;
  jobId: string | null;
  shopName: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
};

export type DraftPreviewShareLookup =
  | { status: "ok"; share: DraftPreviewShareRecord; snapshot: DraftPreviewShareSnapshot }
  | { status: "missing" }
  | { status: "revoked" }
  | { status: "expired" };

function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** 共有スナップショットから機密情報を除去 */
export function sanitizeJobForShareSnapshot(job: Job): Job {
  const {
    shopLoginPassword: _password,
    shopLoginId: _loginId,
    ...safe
  } = job;
  return {
    ...safe,
    // 共有閲覧では常に未公開扱いのプレビュー
    listingStatus: "draft",
    published: false,
  };
}

export function buildDraftPreviewShareUrl(token: string): string {
  return `${SITE_URL}${DRAFT_PREVIEW_SHARE_PATH_PREFIX}/${encodeURIComponent(token)}`;
}

export async function createDraftPreviewShare(input: {
  jobId?: string | null;
  shopName?: string | null;
  job: Job;
  girlReviews?: GirlReview[];
}): Promise<{ share: DraftPreviewShareRecord; url: string }> {
  const supabase = createSupabaseAdmin();
  const token = generateToken();
  const expiresAt = new Date(
    Date.now() + DRAFT_PREVIEW_SHARE_TTL_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const snapshotJob = sanitizeJobForShareSnapshot(input.job);
  const girlReviews = Array.isArray(input.girlReviews) ? input.girlReviews : [];

  let linkedJobId: string | null = input.jobId?.trim() || null;
  if (linkedJobId) {
    const { data: existingJob } = await supabase
      .from("jobs")
      .select("id")
      .eq("id", linkedJobId)
      .maybeSingle();
    if (!existingJob?.id) {
      linkedJobId = null;
    }
  }

  const { data, error } = await supabase
    .from("job_draft_preview_shares")
    .insert({
      token,
      job_id: linkedJobId,
      shop_name: input.shopName?.trim() || snapshotJob.shopName || null,
      snapshot: snapshotJob,
      girl_reviews: girlReviews,
      expires_at: expiresAt,
    })
    .select("id, token, job_id, shop_name, expires_at, revoked_at, created_at")
    .single();

  if (error) throw error;
  if (!data) throw new Error("共有リンクの作成に失敗しました");

  const share: DraftPreviewShareRecord = {
    id: String(data.id),
    token: String(data.token),
    jobId: data.job_id ? String(data.job_id) : null,
    shopName: data.shop_name ? String(data.shop_name) : null,
    expiresAt: String(data.expires_at),
    revokedAt: data.revoked_at ? String(data.revoked_at) : null,
    createdAt: String(data.created_at),
  };

  return { share, url: buildDraftPreviewShareUrl(share.token) };
}

export async function revokeDraftPreviewShare(input: {
  shareId?: string;
  token?: string;
}): Promise<boolean> {
  const supabase = createSupabaseAdmin();
  const shareId = input.shareId?.trim();
  const token = input.token?.trim();
  if (!shareId && !token) {
    throw new Error("shareId または token が必要です");
  }

  let query = supabase
    .from("job_draft_preview_shares")
    .update({ revoked_at: new Date().toISOString() })
    .is("revoked_at", null);

  if (shareId) {
    query = query.eq("id", shareId);
  } else if (token) {
    query = query.eq("token", token);
  }

  const { data, error } = await query.select("id");
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

function isJobSnapshot(value: unknown): value is Job {
  if (!value || typeof value !== "object") return false;
  const job = value as Record<string, unknown>;
  return (
    typeof job.id === "string" &&
    typeof job.shopName === "string" &&
    typeof job.title === "string" &&
    typeof job.salary === "string" &&
    typeof job.lineUrl === "string"
  );
}

export async function lookupDraftPreviewShare(
  token: string,
): Promise<DraftPreviewShareLookup> {
  const normalized = token.trim();
  if (!normalized || normalized.length < 16) {
    return { status: "missing" };
  }

  const supabase = createSupabaseAdmin();
  const { data, error } = await supabase
    .from("job_draft_preview_shares")
    .select(
      "id, token, job_id, shop_name, snapshot, girl_reviews, expires_at, revoked_at, created_at",
    )
    .eq("token", normalized)
    .maybeSingle();

  if (error) throw error;
  if (!data) return { status: "missing" };

  if (data.revoked_at) {
    return { status: "revoked" };
  }

  const expiresAt = new Date(String(data.expires_at));
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
    return { status: "expired" };
  }

  if (!isJobSnapshot(data.snapshot)) {
    return { status: "missing" };
  }

  const girlReviews = Array.isArray(data.girl_reviews)
    ? (data.girl_reviews as GirlReview[])
    : [];

  return {
    status: "ok",
    share: {
      id: String(data.id),
      token: String(data.token),
      jobId: data.job_id ? String(data.job_id) : null,
      shopName: data.shop_name ? String(data.shop_name) : null,
      expiresAt: String(data.expires_at),
      revokedAt: null,
      createdAt: String(data.created_at),
    },
    snapshot: {
      job: sanitizeJobForShareSnapshot(data.snapshot),
      girlReviews,
    },
  };
}
