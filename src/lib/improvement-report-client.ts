import type {
  ShopImprovementReport,
  ShopLightAnalyticsSummary,
} from "@/lib/shop-improvement-report";

/**
 * 店舗ダッシュボード用：分析レポートのクライアント側取得・保存。
 *
 * - 取得は1本にまとめる（ページの先行取得とコンポーネントの取得が重複しない）
 * - 前回の結果をブラウザに保存し、再訪問時は取得完了を待たずに表示する
 *   （表示後に最新の結果で入れ替える）
 *
 * サーバーの型は import type のみ（クライアントバンドルに入れない）。
 */

export type ImprovementReportResponse = {
  ok: boolean;
  status: number;
  report?: ShopImprovementReport;
  light?: ShopLightAnalyticsSummary;
  message?: string;
  /** true の場合は前回の分析結果で、サーバーが最新化している最中 */
  stale?: boolean;
};

const REUSE_WINDOW_MS = 10_000;
const STORAGE_PREFIX = "wnj-improvement-report:v1:";
const STORAGE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

let inflight: Promise<ImprovementReportResponse> | null = null;
let lastResult: { at: number; value: ImprovementReportResponse } | null = null;

async function requestImprovementReport(): Promise<ImprovementReportResponse> {
  console.time("shop-dashboard:report-fetch");
  try {
    const response = await fetch("/api/shop-dashboard/improvement-report", {
      cache: "no-store",
      credentials: "include",
    });
    const body = (await response.json()) as {
      report?: ShopImprovementReport;
      light?: ShopLightAnalyticsSummary;
      message?: string;
      stale?: boolean;
      timings?: Record<string, unknown>;
    };
    if (body.timings) {
      console.info("[shop-dashboard] report timings", body.timings);
    }
    return {
      ok: response.ok,
      status: response.status,
      report: body.report,
      light: body.light,
      message: body.message,
      stale: body.stale,
    };
  } finally {
    console.timeEnd("shop-dashboard:report-fetch");
  }
}

/**
 * 分析レポートを取得する。取得中・直後（10秒以内）の呼び出しは同じ結果を共有する。
 * `force` を指定すると必ず再取得する（更新待ちの再確認用）。
 */
export function fetchImprovementReport(
  options: { force?: boolean } = {},
): Promise<ImprovementReportResponse> {
  if (!options.force) {
    if (inflight) return inflight;
    if (lastResult && Date.now() - lastResult.at < REUSE_WINDOW_MS) {
      return Promise.resolve(lastResult.value);
    }
  } else if (inflight) {
    return inflight;
  }

  const task = requestImprovementReport()
    .then((value) => {
      lastResult = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      inflight = null;
    });
  inflight = task;
  return task;
}

type StoredReport = {
  savedAt: number;
  report?: ShopImprovementReport;
  light?: ShopLightAnalyticsSummary;
};

function currentJstMonthKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  return `${year}-${month}`;
}

/** 前回の結果を読む。別プラン・別月・古すぎるものは使わない（プラン対象外の分析を出さない）。 */
export function readCachedImprovementReport(
  jobId: string,
  plan: string,
): { report?: ShopImprovementReport; light?: ShopLightAnalyticsSummary } | null {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${jobId}`);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredReport;
    if (Date.now() - stored.savedAt > STORAGE_MAX_AGE_MS) return null;
    const month = currentJstMonthKey();
    if (stored.report) {
      if (stored.report.jobId !== jobId) return null;
      if (stored.report.plan !== plan || stored.report.monthKey !== month) return null;
      return { report: stored.report };
    }
    if (stored.light) {
      if (stored.light.jobId !== jobId) return null;
      if (stored.light.plan !== plan || stored.light.monthKey !== month) return null;
      return { light: stored.light };
    }
  } catch {
    // 破損・利用不可は無視
  }
  return null;
}

export function writeCachedImprovementReport(
  value: { report?: ShopImprovementReport; light?: ShopLightAnalyticsSummary },
): void {
  const jobId = value.report?.jobId ?? value.light?.jobId;
  if (!jobId) return;
  try {
    const stored: StoredReport = {
      savedAt: Date.now(),
      report: value.report,
      light: value.report ? undefined : value.light,
    };
    window.localStorage.setItem(`${STORAGE_PREFIX}${jobId}`, JSON.stringify(stored));
  } catch {
    // 容量超過などは無視
  }
}

/** ログアウト時に保存済みの分析結果を消す。 */
export function clearCachedImprovementReports(): void {
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
  inflight = null;
  lastResult = null;
}
