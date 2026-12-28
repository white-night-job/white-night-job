import type { SupabaseClient } from "@supabase/supabase-js";
import { parseJobPlan, type JobPlan } from "@/lib/job-plan";
import { excludeSoftDeletedJobs } from "@/lib/job-soft-delete";

export const DAILY_BOOST_LIMIT = 5;
const TOKYO_TIME_ZONE = "Asia/Tokyo";

export type BoostStats = {
  todayCount: number;
  latestBoostAt: string | null;
};

export type BoostStatsMap = Record<string, BoostStats>;

type BoostRow = {
  job_id: string;
  boosted_at: string;
};

/** 公開一覧・地区内順位の並び替えに使う最小フィールド */
export type SortableJobRow = {
  id: string;
  created_at: string;
  updated_at?: string | null;
  plan?: string | null;
};

export type ListingSortKey = {
  id: string;
  plan?: JobPlan | string | null;
  createdAt: string;
  updatedAt?: string | null;
};

export function getTokyoDayBounds(now = new Date()): {
  startIso: string;
  endIso: string;
} {
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: TOKYO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const nextDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: TOKYO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(`${dateKey}T12:00:00+09:00`).getTime() + 24 * 60 * 60 * 1000);

  return {
    startIso: new Date(`${dateKey}T00:00:00+09:00`).toISOString(),
    endIso: new Date(`${nextDate}T00:00:00+09:00`).toISOString(),
  };
}

export function isBoostedToday(stats: BoostStats | undefined | null): boolean {
  return (stats?.todayCount ?? 0) > 0;
}

/**
 * 表示グループ優先度（大きいほど上）。
 * 1. プレミアム＋上位表示中
 * 2. プレミアム通常
 * 3. スタンダード＋上位表示中
 * 4. ライト＋上位表示中
 * 5. スタンダード通常
 * 6. ライト通常
 */
export function listingDisplayGroupRank(
  plan: JobPlan | string | null | undefined,
  boosted: boolean,
): number {
  const normalized = parseJobPlan(plan);
  // Uncontracted store-info listings always sort below paid plans.
  if (normalized === "uncontracted") return 0;
  if (normalized === "premium") return boosted ? 6 : 5;
  if (normalized === "standard") return boosted ? 4 : 2;
  return boosted ? 3 : 1;
}

function toSortKey(row: SortableJobRow): ListingSortKey {
  return {
    id: row.id,
    plan: row.plan,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * 求人一覧・検索・地区内順位の共通比較。
 * グループ内は既存の上位表示ロジック → 更新日時 → 作成日時 → ID。
 */
export function compareJobsForListing(
  a: ListingSortKey,
  b: ListingSortKey,
  boostMap: BoostStatsMap,
): number {
  const aBoost = boostMap[a.id] ?? { todayCount: 0, latestBoostAt: null };
  const bBoost = boostMap[b.id] ?? { todayCount: 0, latestBoostAt: null };
  const aBoosted = isBoostedToday(aBoost);
  const bBoosted = isBoostedToday(bBoost);

  const groupDiff =
    listingDisplayGroupRank(b.plan, bBoosted) -
    listingDisplayGroupRank(a.plan, aBoosted);
  if (groupDiff !== 0) return groupDiff;

  // 同じグループ内：既存の上位表示ロジック（回数 → 最新ブースト時刻）
  if (aBoost.todayCount !== bBoost.todayCount) {
    return bBoost.todayCount - aBoost.todayCount;
  }

  if (aBoost.latestBoostAt && bBoost.latestBoostAt) {
    const boostTimeDiff =
      new Date(bBoost.latestBoostAt).getTime() -
      new Date(aBoost.latestBoostAt).getTime();
    if (boostTimeDiff !== 0) return boostTimeDiff;
  } else if (aBoost.latestBoostAt) {
    return -1;
  } else if (bBoost.latestBoostAt) {
    return 1;
  }

  const aUpdated = a.updatedAt ?? a.createdAt;
  const bUpdated = b.updatedAt ?? b.createdAt;
  const updatedDiff =
    new Date(bUpdated).getTime() - new Date(aUpdated).getTime();
  if (updatedDiff !== 0) return updatedDiff;

  const createdDiff =
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  if (createdDiff !== 0) return createdDiff;

  return a.id.localeCompare(b.id);
}

export function sortJobRowsByBoost<T extends SortableJobRow>(
  rows: T[],
  boostMap: BoostStatsMap,
): T[] {
  return [...rows].sort((a, b) =>
    compareJobsForListing(toSortKey(a), toSortKey(b), boostMap),
  );
}

/** Rank within a job set using the same sort as the public listing. */
export function calculateListingRank(
  jobId: string,
  jobs: SortableJobRow[],
  boostMap: BoostStatsMap,
): { rank: number | null; total: number } {
  const sorted = sortJobRowsByBoost(jobs, boostMap);
  const index = sorted.findIndex((job) => job.id === jobId);
  return {
    rank: index >= 0 ? index + 1 : null,
    total: jobs.length,
  };
}

export function calculateDistrictRank(
  jobId: string,
  districtJobs: SortableJobRow[],
  boostMap: BoostStatsMap,
): { rank: number; total: number } {
  const { rank, total } = calculateListingRank(jobId, districtJobs, boostMap);
  return {
    // Compatible with callers that assume a number (published jobs only).
    rank: rank ?? Math.max(total, 1),
    total,
  };
}

export type JobListingRanks = {
  sapporoRank: number | null;
  sapporoTotal: number;
  districtRank: number | null;
  districtTotal: number;
  district: string;
};

type RankJobRow = SortableJobRow & {
  district: string;
};

/**
 * Compute Sapporo-wide and district ranks from published jobs only.
 * Returns null ranks when the target job is not in the published set.
 */
export async function fetchListingRanksForJobs(
  supabase: SupabaseClient,
  targets: Array<{ jobId: string; district: string }>,
): Promise<Record<string, JobListingRanks>> {
  const empty: Record<string, JobListingRanks> = {};
  for (const target of targets) {
    empty[target.jobId] = {
      sapporoRank: null,
      sapporoTotal: 0,
      districtRank: null,
      districtTotal: 0,
      district: target.district,
    };
  }
  if (targets.length === 0) return empty;

  const { data, error } = await excludeSoftDeletedJobs(
    supabase
      .from("jobs")
      .select("id, district, created_at, updated_at, plan")
      .eq("published", true),
  );

  if (error) throw error;

  const published = (data ?? []) as RankJobRow[];
  const boostMap = await fetchBoostStatsForJobs(
    supabase,
    published.map((row) => row.id),
  );
  const sapporoTotal = published.length;

  const byDistrict = new Map<string, RankJobRow[]>();
  for (const row of published) {
    const list = byDistrict.get(row.district) ?? [];
    list.push(row);
    byDistrict.set(row.district, list);
  }

  const result: Record<string, JobListingRanks> = {};
  for (const target of targets) {
    const districtJobs = byDistrict.get(target.district) ?? [];
    const sapporo = calculateListingRank(target.jobId, published, boostMap);
    const district = calculateListingRank(target.jobId, districtJobs, boostMap);
    result[target.jobId] = {
      sapporoRank: sapporo.rank,
      sapporoTotal,
      districtRank: district.rank,
      districtTotal: districtJobs.length,
      district: target.district,
    };
  }
  return result;
}

export async function fetchListingRanksForJob(
  supabase: SupabaseClient,
  jobId: string,
  district: string,
): Promise<JobListingRanks> {
  const map = await fetchListingRanksForJobs(supabase, [{ jobId, district }]);
  return (
    map[jobId] ?? {
      sapporoRank: null,
      sapporoTotal: 0,
      districtRank: null,
      districtTotal: 0,
      district,
    }
  );
}

function emptyBoostStatsMap(jobIds: string[]): BoostStatsMap {
  return Object.fromEntries(
    jobIds.map((id) => [id, { todayCount: 0, latestBoostAt: null }]),
  );
}

/** PostgREST が1回で返す行数の上限 */
const MAX_BOOST_ROWS = 1000;

/**
 * 本日の上位表示を全店舗分まとめて取得する（求人の取得と並行して実行するため）。
 * 取得失敗や上限到達で全件そろわない場合は null を返し、呼び出し側は求人ID指定で取得する。
 */
export async function fetchTodayBoostRows(
  supabase: SupabaseClient,
): Promise<BoostRow[] | null> {
  const { startIso, endIso } = getTokyoDayBounds();
  try {
    const { data, error } = await supabase
      .from("shop_boosts")
      .select("job_id, boosted_at")
      .gte("boosted_at", startIso)
      .lt("boosted_at", endIso);
    if (error) return null;
    const rows = (data ?? []) as BoostRow[];
    return rows.length < MAX_BOOST_ROWS ? rows : null;
  } catch {
    return null;
  }
}

/** prefetchedRows（fetchTodayBoostRows の結果）があれば、追加の問い合わせをせずに集計する。 */
export async function fetchBoostStatsForJobs(
  supabase: SupabaseClient,
  jobIds: string[],
  prefetchedRows?: BoostRow[] | null,
): Promise<BoostStatsMap> {
  if (jobIds.length === 0) return {};

  const map = emptyBoostStatsMap(jobIds);

  try {
    let rows = prefetchedRows;
    if (!rows) {
      const { startIso, endIso } = getTokyoDayBounds();
      const { data, error } = await supabase
        .from("shop_boosts")
        .select("job_id, boosted_at")
        .in("job_id", jobIds)
        .gte("boosted_at", startIso)
        .lt("boosted_at", endIso);

      if (error) throw error;
      rows = (data ?? []) as BoostRow[];
    }

    for (const row of rows) {
      const stats = map[row.job_id];
      if (!stats) continue;
      stats.todayCount += 1;
      if (!stats.latestBoostAt || row.boosted_at > stats.latestBoostAt) {
        stats.latestBoostAt = row.boosted_at;
      }
    }
  } catch {
    return emptyBoostStatsMap(jobIds);
  }

  return map;
}

export async function countTodayBoosts(
  supabase: SupabaseClient,
  jobId: string,
): Promise<number> {
  const stats = await fetchBoostStatsForJobs(supabase, [jobId]);
  return stats[jobId]?.todayCount ?? 0;
}

export async function insertShopBoost(
  supabase: SupabaseClient,
  jobId: string,
): Promise<void> {
  const { error } = await supabase.from("shop_boosts").insert({ job_id: jobId });
  if (error) throw error;

  // Denormalized mirrors for ops/debug. Never touch listing_priority.
  const todayCount = await countTodayBoosts(supabase, jobId);
  const { error: updateError } = await supabase
    .from("jobs")
    .update({
      boost_count: todayCount,
      last_boost_at: new Date().toISOString(),
    })
    .eq("id", jobId);

  if (updateError) {
    console.warn(
      "[shop-boosts] optional boost_count/last_boost_at update skipped:",
      updateError.message,
    );
  }
}
