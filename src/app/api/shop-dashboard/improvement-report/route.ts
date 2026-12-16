import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getErrorMessage } from "@/lib/api-error";
import { getPlanFeatures } from "@/lib/job-plan";
import { getAuthenticatedShopJobId } from "@/lib/shop-auth";
import {
  getShopScopedCache,
  setShopScopedCache,
} from "@/lib/shop-scoped-cache";
import {
  buildShopLightAnalyticsSummary,
  type ShopLightAnalyticsSummary,
} from "@/lib/shop-improvement-report";
import {
  loadReportContext,
  REPORT_CACHE_TTL_MS,
  resolveImprovementReport,
} from "@/lib/shop-improvement-report-service";
import { createSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const REPORT_LOAD_ERROR_MESSAGE =
  "レポートを読み込めませんでした。時間をおいて再度お試しください";

/**
 * アクセス・応募分析・レポート。
 * - 店舗は自店舗（Cookie の job_id）のみ取得可能
 * - 管理者は ?jobId= で全店舗を確認可能
 * - プラン判定はサーバー側で行う。ライトには簡易集計（light）と
 *   表示回数の月別推移のみを返し、改善レポート（report）は返さない
 * - 改善レポートは前回の分析結果を優先して返し、求人・口コミの更新後や
 *   期限切れの場合は前回結果を即返してバックグラウンドで再分析する
 */
async function isAdminSafe(): Promise<boolean> {
  // ADMIN_PASSWORD 未設定の環境では例外になるため、店舗判定を止めない。
  try {
    return await isAdminAuthenticated();
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const startedAt = Date.now();
  const [shopJobId, isAdmin] = await Promise.all([
    getAuthenticatedShopJobId(),
    isAdminSafe(),
  ]);

  const requestedJobId = new URL(request.url).searchParams.get("jobId")?.trim();
  const jobId = isAdmin && requestedJobId ? requestedJobId : shopJobId;

  if (!jobId) {
    return NextResponse.json({ message: "ログインしてください。" }, { status: 401 });
  }
  if (!isAdmin && jobId !== shopJobId) {
    return NextResponse.json({ message: "権限がありません。" }, { status: 403 });
  }

  try {
    const supabase = createSupabaseAdmin();
    // プラン・更新時刻（求人／口コミ）を並列で取得
    const context = await loadReportContext(supabase, jobId);
    if (!context) {
      return NextResponse.json({ message: "求人が見つかりません。" }, { status: 404 });
    }
    const { plan, monthKey } = context;

    // ライトは簡易集計＋表示回数の月別推移のみ。詳細クリック・改善レポートは
    // サーバー側で返さないため、APIを直接呼んでも取得できない。
    if (!getPlanFeatures(plan).analytics) {
      const cacheKey = `shop-light-analytics:v3:${jobId}:${monthKey}`;
      const cached = getShopScopedCache<ShopLightAnalyticsSummary>(
        cacheKey,
        jobId,
      );
      if (cached) {
        return NextResponse.json({ light: cached, cache: "hit" });
      }

      const light = await buildShopLightAnalyticsSummary(supabase, jobId, plan);
      setShopScopedCache(cacheKey, jobId, light, REPORT_CACHE_TTL_MS);
      return NextResponse.json({ light, cache: "miss" });
    }

    const resolved = await resolveImprovementReport(supabase, jobId, context);
    const totalMs = Date.now() - startedAt;
    console.info("[shop-dashboard/improvement-report]", {
      jobId,
      cache: resolved.cache,
      totalMs,
    });

    return NextResponse.json({
      report: resolved.report,
      cache: resolved.cache,
      // true の場合は前回の分析結果。バックグラウンドで更新中
      stale: resolved.stale,
      timings: { totalMs, cache: resolved.cache },
    });
  } catch (error) {
    // DBエラー等の詳細はサーバーログのみ。店舗側には固定の日本語メッセージを返す。
    console.error("[shop-dashboard/improvement-report]", {
      jobId,
      message: getErrorMessage(error, "unknown error"),
      error,
    });
    return NextResponse.json(
      { message: REPORT_LOAD_ERROR_MESSAGE },
      { status: 500 },
    );
  }
}
