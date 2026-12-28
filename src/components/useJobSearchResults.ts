"use client";

import { useEffect, useState } from "react";
import {
  getCachedJobSearch,
  jobFiltersKey,
  searchJobs,
} from "@/lib/job-search-client";
import { JOBS_UPDATED_EVENT } from "@/lib/job-storage";
import type { Job, JobFilters } from "@/types/job";

type JobSearchResults = {
  /** 表示中の結果に対応する検索条件。取得が終わるまでは前の条件のまま。 */
  filters: JobFilters;
  jobs: Job[];
  /** 一度でも結果（またはエラー）を受け取ったか */
  ready: boolean;
  error: string;
};

/**
 * 検索結果を取得する。条件が変わっても、新しい結果が届くまでは前の結果を保持し、
 * 条件・件数・一覧をまとめて切り替える。追い越された古い応答は捨てる。
 */
export function useJobSearchResults(filters: JobFilters): JobSearchResults {
  const key = jobFiltersKey(filters);
  const [results, setResults] = useState<JobSearchResults>(() => {
    // ブラウザバックで戻ったときに高さが変わらないよう、取得済みの一覧から始める。
    const cached = getCachedJobSearch(filters);
    return { filters, jobs: cached ?? [], ready: cached !== null, error: "" };
  });

  useEffect(() => {
    let latestRequest = 0;

    const load = () => {
      const requestId = ++latestRequest;
      searchJobs(filters)
        .then((jobs) => {
          if (requestId !== latestRequest) return;
          setResults((current) =>
            current.ready &&
            !current.error &&
            current.jobs === jobs &&
            jobFiltersKey(current.filters) === key
              ? current
              : { filters, jobs, ready: true, error: "" },
          );
        })
        .catch((err: unknown) => {
          if (requestId !== latestRequest) return;
          // 次の検索に置き換えられた通信。結果は次の検索側で反映する。
          if (err instanceof DOMException && err.name === "AbortError") return;
          setResults({
            filters,
            jobs: [],
            ready: true,
            error:
              err instanceof Error ? err.message : "求人を取得できませんでした。",
          });
        });
    };

    load();
    window.addEventListener(JOBS_UPDATED_EVENT, load);
    return () => {
      latestRequest = -1;
      window.removeEventListener(JOBS_UPDATED_EVENT, load);
    };
    // filters は毎回新しいオブジェクトになり得るため、内容（key）が変わったときだけ取得する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return results;
}
