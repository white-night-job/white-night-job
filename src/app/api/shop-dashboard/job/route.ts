import { NextResponse } from "next/server";
import { getErrorMessage } from "@/lib/api-error";
import { SESSION_EXPIRED_MESSAGE } from "@/lib/auth-session-messages";
import { rowToJob } from "@/lib/job-db";
import { runAutoNotificationsAfterJobChange } from "@/lib/line-auto-notify";
import { getAuthenticatedShopJobId } from "@/lib/shop-auth";
import {
  normalizeShopJobPayload,
  shopPayloadToRow,
  validateShopJobPayload,
} from "@/lib/shop-job-db";
import { scheduleImprovementReportWarm } from "@/lib/shop-improvement-report-service";
import { invalidateShopScopedCache } from "@/lib/shop-scoped-cache";
import { isJobSoftDeleted } from "@/lib/job-soft-delete";
import { createSupabaseAdmin } from "@/lib/supabase";
import { revalidateTag } from "next/cache";

export const dynamic = "force-dynamic";

/** Admin-only job columns — never accept from shop PATCH. */
const ADMIN_ONLY_BODY_KEYS = [
  "listing_priority",
  "listingPriority",
  "pickup_enabled",
  "pickupEnabled",
  "chat_recommend_enabled",
  "chatRecommendEnabled",
  "chat_recommend_priority",
  "chatRecommendPriority",
  "chat_recommend_comment",
  "chatRecommendComment",
  "chat_recommend_beginner",
  "chatRecommendBeginner",
  "chat_recommend_no_alcohol_ok",
  "chatRecommendNoAlcoholOk",
  "chat_recommend_shuttle",
  "chatRecommendShuttle",
  "chat_recommend_privacy",
  "chatRecommendPrivacy",
  "chat_recommend_high_salary",
  "chatRecommendHighSalary",
  "chat_recommend_relaxed",
  "chatRecommendRelaxed",
  "chat_recommend_high_earning",
  "chatRecommendHighEarning",
  "listing_plan",
  "listingPlan",
  "plan",
  "line_recommend_notify",
  "lineRecommendNotify",
  "new_listing_enabled",
  "newListingEnabled",
  "posted_at",
  "postedAt",
  "published",
  "open_date",
  "openDate",
] as const;

function stripAdminOnlyFields(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object") return {};
  const next = { ...(body as Record<string, unknown>) };
  for (const key of ADMIN_ONLY_BODY_KEYS) {
    delete next[key];
  }
  return next;
}

/** Load full job for the authenticated shop (edit form). */
export async function GET() {
  const startedAt = Date.now();
  const jobId = await getAuthenticatedShopJobId();
  if (!jobId) {
    return NextResponse.json({ message: SESSION_EXPIRED_MESSAGE }, { status: 401 });
  }

  try {
    const supabase = createSupabaseAdmin();
    // Single-row fetch for edit form; scoped by authenticated jobId.
    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", jobId)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ message: "求人が見つかりません。" }, { status: 404 });
    }
    if (isJobSoftDeleted(data)) {
      return NextResponse.json(
        { message: "削除済みの店舗は利用できません。" },
        { status: 403 },
      );
    }

    console.info("[shop-dashboard/job]", {
      jobId,
      totalMs: Date.now() - startedAt,
    });

    return NextResponse.json({
      job: rowToJob(data),
      timings: { totalMs: Date.now() - startedAt },
    });
  } catch (error) {
    return NextResponse.json(
      { message: getErrorMessage(error, "求人の取得に失敗しました。") },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const jobId = await getAuthenticatedShopJobId();
  if (!jobId) {
    return NextResponse.json({ message: SESSION_EXPIRED_MESSAGE }, { status: 401 });
  }

  try {
    const rawBody = await request.json();
    const body = stripAdminOnlyFields(rawBody);

    if ("jobId" in body) {
      const requestedJobId = String(body.jobId ?? "");
      if (requestedJobId && requestedJobId !== jobId) {
        return NextResponse.json(
          { message: "他店舗の情報は編集できません。" },
          { status: 403 },
        );
      }
    }

    const payload = normalizeShopJobPayload(body);
    const validationError = validateShopJobPayload(payload);
    if (validationError) {
      return NextResponse.json({ message: validationError }, { status: 400 });
    }

    // Shop updates must never touch listing_priority / pickup / AI priority / plan.
    const row = shopPayloadToRow(payload);

    const supabase = createSupabaseAdmin();
    const { data: previous } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", jobId)
      .maybeSingle();

    if (!previous) {
      return NextResponse.json({ message: "求人が見つかりません。" }, { status: 404 });
    }
    if (isJobSoftDeleted(previous)) {
      return NextResponse.json(
        { message: "削除済みの店舗は編集できません。" },
        { status: 403 },
      );
    }

    const { data, error } = await supabase
      .from("jobs")
      .update(row)
      .eq("id", jobId)
      .is("deleted_at", null)
      .select("*")
      .single();

    if (error) throw error;

    invalidateShopScopedCache(jobId);
    revalidateTag(`job-detail:${jobId}`);
    // 次に開いたときに分析結果がすぐ表示できるよう、保存後にバックグラウンドで再分析する
    scheduleImprovementReportWarm(jobId);

    const before = previous ? rowToJob(previous) : null;
    const after = rowToJob(data);
    void runAutoNotificationsAfterJobChange({ before, after });

    return NextResponse.json({ job: after });
  } catch (error) {
    return NextResponse.json(
      { message: getErrorMessage(error, "求人の更新に失敗しました。") },
      { status: 500 },
    );
  }
}
