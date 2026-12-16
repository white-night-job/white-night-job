import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { getPlanFeatures, parseJobPlan, type JobPlan } from "@/lib/job-plan";
import {
  readAnalysisCache,
  writeAnalysisCache,
} from "@/lib/shop-analysis-cache";
import {
  buildShopImprovementReport,
  getReportMonthRanges,
  type ShopImprovementReport,
} from "@/lib/shop-improvement-report";
import { createSupabaseAdmin } from "@/lib/supabase";

/**
 * 改善レポートの取得（キャッシュ優先）。
 *
 * 1. メモリ → DB の順に探し、最新ならそのまま返す（分析は再実行しない）
 * 2. 求人・口コミの更新などで古くなっていても、前回の結果を即返し、
 *    再分析はレスポンス後にバックグラウンドで行う（stale-while-revalidate）
 * 3. 一度も分析していない場合のみ、その場で分析する
 *
 * 分析ロジック自体（buildShopImprovementReport）は変更しない。
 */

/** 分析ロジックを変更したら上げる。上げると古い結果は再分析される。 */
const REPORT_LOGIC_VERSION = "v7";

/** 当月データの再集計は数時間単位で十分。 */
export const REPORT_CACHE_TTL_MS = 3 * 60 * 60 * 1000;

const MEMORY_LIMIT = 200;

type StoredReport = {
  report: ShopImprovementReport;
  contentVersion: string;
  generatedAt: number;
};

const memory = new Map<string, StoredReport>();
const inflight = new Map<string, Promise<StoredReport>>();

export type ReportContext = {
  plan: JobPlan;
  monthKey: string;
  contentVersion: string;
};

export type ResolvedReport = {
  report: ShopImprovementReport;
  /** hit=メモリ / db=DB / stale=古い結果を返し再分析中 / miss=その場で分析 */
  cache: "hit" | "db" | "stale" | "miss";
  stale: boolean;
};

function scopeOf(monthKey: string, plan: JobPlan): string {
  return `${monthKey}:${plan}`;
}

function memoryKey(jobId: string, scope: string): string {
  return `${jobId}:${scope}`;
}

function remember(key: string, stored: StoredReport): void {
  memory.delete(key);
  memory.set(key, stored);
  while (memory.size > MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
}

function isFresh(stored: StoredReport, contentVersion: string): boolean {
  return (
    stored.contentVersion === contentVersion &&
    Date.now() - stored.generatedAt < REPORT_CACHE_TTL_MS
  );
}

/**
 * プランと「分析対象の版」（求人・口コミの更新時刻）を取得する。
 * 独立したクエリなので並列で実行する。
 */
export async function loadReportContext(
  supabase: SupabaseClient,
  jobId: string,
): Promise<ReportContext | null> {
  const [jobResult, reviewResult] = await Promise.all([
    supabase.from("jobs").select("plan, updated_at").eq("id", jobId).maybeSingle(),
    // job_girl_reviews 未作成時はエラーになるが、求人の更新時刻のみで判定する
    Promise.resolve(
      supabase
        .from("job_girl_reviews")
        .select("updated_at")
        .eq("job_id", jobId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ).then(
      (result) => result,
      () => ({ data: null, error: null }),
    ),
  ]);

  if (jobResult.error) throw jobResult.error;
  if (!jobResult.data) return null;

  const latestReviewAt = String(reviewResult.data?.updated_at ?? "");
  return {
    plan: parseJobPlan(jobResult.data.plan),
    monthKey: getReportMonthRanges().monthKey,
    contentVersion: `${REPORT_LOGIC_VERSION}|${jobResult.data.updated_at ?? ""}|${latestReviewAt}`,
  };
}

/** 分析を実行して保存する。同じ店舗・同じ範囲の同時実行は1つにまとめる。 */
function rebuild(
  supabase: SupabaseClient,
  jobId: string,
  context: ReportContext,
): Promise<StoredReport> {
  const scope = scopeOf(context.monthKey, context.plan);
  const key = memoryKey(jobId, scope);
  const running = inflight.get(key);
  if (running) return running;

  const task = (async () => {
    const startedAt = Date.now();
    const report = await buildShopImprovementReport(
      supabase,
      jobId,
      context.plan,
      new Date(),
      { cache: { supabase, jobId } },
    );
    const stored: StoredReport = {
      report,
      contentVersion: context.contentVersion,
      generatedAt: Date.now(),
    };
    remember(key, stored);
    await writeAnalysisCache(
      supabase,
      jobId,
      "improvement-report",
      scope,
      context.contentVersion,
      { report, generatedAt: stored.generatedAt },
    );
    console.info("[shop-dashboard/improvement-report] rebuilt", {
      jobId,
      buildMs: Date.now() - startedAt,
    });
    return stored;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, task);
  return task;
}

/** レスポンス後に実行する。リクエスト外（スクリプト等）では通常の非同期で実行する。 */
function runInBackground(task: () => Promise<unknown>): void {
  const safe = async () => {
    try {
      await task();
    } catch (error) {
      console.error("[shop-dashboard/improvement-report] background failed", error);
    }
  };
  try {
    after(safe);
  } catch {
    void safe();
  }
}

export async function resolveImprovementReport(
  supabase: SupabaseClient,
  jobId: string,
  context: ReportContext,
): Promise<ResolvedReport> {
  const scope = scopeOf(context.monthKey, context.plan);
  const key = memoryKey(jobId, scope);

  let stored = memory.get(key) ?? null;
  if (stored && isFresh(stored, context.contentVersion)) {
    return { report: stored.report, cache: "hit", stale: false };
  }

  if (!stored) {
    const persisted = await readAnalysisCache<{
      report: ShopImprovementReport;
      generatedAt?: number;
    }>(supabase, jobId, "improvement-report", scope);
    if (persisted?.payload?.report) {
      stored = {
        report: persisted.payload.report,
        contentVersion: persisted.contentVersion,
        generatedAt: persisted.generatedAt,
      };
      remember(key, stored);
      if (isFresh(stored, context.contentVersion)) {
        return { report: stored.report, cache: "db", stale: false };
      }
    }
  }

  if (stored) {
    // 前回の結果を即返し、最新化はバックグラウンドで行う
    runInBackground(() => rebuild(supabase, jobId, context));
    return { report: stored.report, cache: "stale", stale: true };
  }

  const built = await rebuild(supabase, jobId, context);
  return { report: built.report, cache: "miss", stale: false };
}

/**
 * 求人更新後など、次回表示までに分析結果を最新にしておく。
 * 分析対象外のプラン（ライト・未契約）では何もしない。
 */
export async function warmImprovementReport(jobId: string): Promise<void> {
  try {
    const supabase = createSupabaseAdmin();
    const context = await loadReportContext(supabase, jobId);
    if (!context || !getPlanFeatures(context.plan).analytics) return;
    await rebuild(supabase, jobId, context);
  } catch (error) {
    console.error("[shop-dashboard/improvement-report] warm failed", error);
  }
}

/** 保存系APIから呼ぶ。レスポンス後にバックグラウンドで分析結果を最新化する。 */
export function scheduleImprovementReportWarm(jobId: string): void {
  runInBackground(() => warmImprovementReport(jobId));
}
