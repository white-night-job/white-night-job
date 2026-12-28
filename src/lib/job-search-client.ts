import { fetchJobs, JOBS_UPDATED_EVENT } from "@/lib/job-storage";
import type { Job, JobFilters } from "@/types/job";

/** この時間内の同じ条件の検索は、取得済みの結果をそのまま使う。 */
const FRESH_MS = 30_000;

type CacheEntry = { jobs: Job[]; savedAt: number };

const resultCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<Job[]>>();
let activeSearch: { key: string; controller: AbortController } | null = null;

export function jobFiltersKey(filters: JobFilters): string {
  return JSON.stringify([
    filters.districts ?? [],
    filters.jobTypes ?? [],
    filters.query ?? null,
    filters.minSalary ?? null,
    filters.benefits ?? [],
  ]);
}

/** 取得済みの結果。古くなっていても返す（表示しながら裏で更新するため）。 */
export function getCachedJobSearch(filters: JobFilters): Job[] | null {
  return resultCache.get(jobFiltersKey(filters))?.jobs ?? null;
}

/** 同じ条件の取得は1本にまとめ、直近の結果があれば通信しない。 */
export function loadJobs(
  filters: JobFilters,
  options?: { signal?: AbortSignal },
): Promise<Job[]> {
  const key = jobFiltersKey(filters);
  const cached = resultCache.get(key);
  if (cached && Date.now() - cached.savedAt < FRESH_MS) {
    return Promise.resolve(cached.jobs);
  }

  const existing = inflight.get(key);
  if (existing) return existing;

  const request: Promise<Job[]> = fetchJobs(filters, options)
    .then((jobs) => {
      // 取得中に求人が更新された場合、その結果は古い可能性があるので保存しない。
      if (inflight.get(key) !== request) return jobs;
      const previous = resultCache.get(key)?.jobs;
      // 内容が同じなら同じ配列を返し、カードの再描画を避ける。
      const next =
        previous && JSON.stringify(previous) === JSON.stringify(jobs)
          ? previous
          : jobs;
      resultCache.set(key, { jobs: next, savedAt: Date.now() });
      return next;
    })
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

/** メインの検索。条件が変わったら、前の検索の通信は中断する。 */
export function searchJobs(filters: JobFilters): Promise<Job[]> {
  const key = jobFiltersKey(filters);
  if (activeSearch && activeSearch.key !== key) {
    activeSearch.controller.abort();
    inflight.delete(activeSearch.key);
    activeSearch = null;
  }
  if (activeSearch) return loadJobs(filters);

  const search = { key, controller: new AbortController() };
  activeSearch = search;
  return loadJobs(filters, { signal: search.controller.signal }).finally(() => {
    if (activeSearch === search) activeSearch = null;
  });
}

if (typeof window !== "undefined") {
  window.addEventListener(JOBS_UPDATED_EVENT, () => {
    resultCache.forEach((entry) => {
      entry.savedAt = 0;
    });
    inflight.clear();
  });
}
