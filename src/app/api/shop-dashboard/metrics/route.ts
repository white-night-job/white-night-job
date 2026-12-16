import { NextResponse } from "next/server";
import { getErrorMessage } from "@/lib/api-error";
import {
  emptyApplicationDetail,
  fetchApplicationCountsForJob,
} from "@/lib/job-applications";
import { countImpressionsForJob } from "@/lib/job-analytics";
import { getAuthenticatedShopJobId } from "@/lib/shop-auth";
import {
  countTodayBoosts,
  DAILY_BOOST_LIMIT,
  fetchListingRanksForJob,
} from "@/lib/shop-boosts";
import {
  getShopScopedCache,
  setShopScopedCache,
  shopDashboardMetricsCacheKey,
} from "@/lib/shop-scoped-cache";
import { createSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const METRICS_CACHE_TTL_MS = 12_000;

type MetricsPayload = {
  applicationDetail: ReturnType<typeof emptyApplicationDetail>;
  viewCount: number;
  sapporoRank: number | null;
  sapporoTotal: number;
  districtRank: number | null;
  districtTotal: number;
  boostRemaining: number;
  boostLimit: number;
  district: string;
  published: boolean;
};

export async function GET() {
  const startedAt = Date.now();
  const timings: Record<string, number> = {};
  const mark = (label: string, from: number) => {
    timings[label] = Date.now() - from;
  };

  const jobId = await getAuthenticatedShopJobId();
  if (!jobId) {
    return NextResponse.json({ message: "ログインしてください。" }, { status: 401 });
  }

  const cacheKey = shopDashboardMetricsCacheKey(jobId);
  const cached = getShopScopedCache<MetricsPayload>(cacheKey, jobId);
  if (cached) {
    console.info("[shop-dashboard/metrics] cache-hit", {
      jobId,
      totalMs: Date.now() - startedAt,
    });
    return NextResponse.json({
      ...cached,
      cache: "hit",
      timings: { totalMs: Date.now() - startedAt, cache: "hit" },
    });
  }

  try {
    const supabase = createSupabaseAdmin();

    // 独立した取得（求人の地区・応募数・表示回数・本日の上位表示回数）を同時に実行する。
    // 順位の算出だけは地区が必要なため、その後に実行する。
    const parallelStarted = Date.now();
    const jobPromise = (async () => {
      const started = Date.now();
      const result = await supabase
        .from("jobs")
        .select("id, district, published")
        .eq("id", jobId)
        .maybeSingle();
      mark("jobMs", started);
      return result;
    })();
    const countsPromise = (async () => {
      const started = Date.now();
      try {
        const [counts, impressions] = await Promise.all([
          fetchApplicationCountsForJob(supabase, jobId),
          countImpressionsForJob(supabase, jobId),
        ]);
        return { ok: true as const, counts, impressions };
      } catch (error) {
        console.error("[shop-dashboard/metrics] counts failed", error);
        return { ok: false as const };
      } finally {
        mark("countsMs", started);
      }
    })();
    const boostPromise = (async () => {
      try {
        return await countTodayBoosts(supabase, jobId);
      } catch (error) {
        console.error("[shop-dashboard/metrics] boost count failed", error);
        return null;
      }
    })();

    const { data: jobRow, error: jobError } = await jobPromise;
    if (jobError) throw jobError;
    if (!jobRow) {
      return NextResponse.json({ message: "求人が見つかりません。" }, { status: 404 });
    }

    const rankPromise = (async () => {
      const started = Date.now();
      try {
        return await fetchListingRanksForJob(
          supabase,
          jobId,
          String(jobRow.district ?? ""),
        );
      } catch (error) {
        console.error("[shop-dashboard/metrics] rank failed", error);
        return null;
      } finally {
        mark("rankMs", started);
      }
    })();

    const [countsResult, todayBoostCount, ranks] = await Promise.all([
      countsPromise,
      boostPromise,
      rankPromise,
    ]);
    mark("parallelMs", parallelStarted);

    let applicationDetail = emptyApplicationDetail();
    let viewCount = 0;
    if (countsResult.ok) {
      applicationDetail = {
        ...emptyApplicationDetail(),
        line: countsResult.counts.line,
        phone: countsResult.counts.phone,
        total: countsResult.counts.total,
      };
      viewCount = countsResult.impressions;
    }

    let sapporoRank: number | null = null;
    let sapporoTotal = 0;
    let districtRank: number | null = null;
    let districtTotal = 0;
    let boostRemaining = DAILY_BOOST_LIMIT;
    const boostLimit = DAILY_BOOST_LIMIT;
    const published = jobRow.published === true;

    if (ranks) {
      sapporoRank = ranks.sapporoRank;
      sapporoTotal = ranks.sapporoTotal;
      districtRank = ranks.districtRank;
      districtTotal = ranks.districtTotal;
    }
    if (todayBoostCount != null) {
      boostRemaining = Math.max(0, DAILY_BOOST_LIMIT - todayBoostCount);
    }

    const payload: MetricsPayload = {
      applicationDetail,
      viewCount,
      sapporoRank,
      sapporoTotal,
      districtRank,
      districtTotal,
      boostRemaining,
      boostLimit,
      district: String(jobRow.district ?? ""),
      published,
    };

    setShopScopedCache(cacheKey, jobId, payload, METRICS_CACHE_TTL_MS);
    timings.totalMs = Date.now() - startedAt;
    console.info("[shop-dashboard/metrics]", { jobId, timings });

    return NextResponse.json({ ...payload, cache: "miss", timings });
  } catch (error) {
    return NextResponse.json(
      { message: getErrorMessage(error, "数値の取得に失敗しました。") },
      { status: 500 },
    );
  }
}
