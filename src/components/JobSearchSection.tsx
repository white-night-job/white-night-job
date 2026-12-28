"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import type { JobFilters } from "@/types/job";
import {
  formatDistrictSelectionLabel,
  formatJobTypeSelectionLabel,
  parseJobFiltersFromParams,
} from "@/lib/job-filters";
import { luxurySectionDivider, luxurySectionHeading } from "@/lib/luxury-styles";
import { JobFilterSearch } from "./JobFilterSearch";
import { JobList } from "./JobList";
import { RelatedListingSections } from "./RelatedListingSections";
import { useJobSearchResults } from "./useJobSearchResults";

type JobSearchSectionProps = {
  title: string;
  showJobList?: boolean;
  resultsPath?: string;
};

function getFilterLabel(filters: JobFilters) {
  return [
    filters.districts.length > 0
      ? formatDistrictSelectionLabel(filters.districts)
      : null,
    filters.jobTypes.length > 0
      ? formatJobTypeSelectionLabel(filters.jobTypes)
      : null,
    filters.query,
    filters.minSalary
      ? `${Number(filters.minSalary).toLocaleString()}円以上`
      : null,
    ...(filters.benefits ?? []),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function JobSearchSection({
  title,
  showJobList = true,
  resultsPath,
}: JobSearchSectionProps) {
  // 検索条件はURLだけを正とする。検索・戻る・進むのどれでも同じ経路で反映される。
  const searchParams = useSearchParams();
  const urlFilters = useMemo(
    () =>
      parseJobFiltersFromParams({
        district: searchParams.getAll("district"),
        jobType: searchParams.getAll("jobType"),
        q: searchParams.get("q") ?? undefined,
        minSalary: searchParams.get("minSalary") ?? undefined,
        benefit: searchParams.getAll("benefit"),
      }),
    [searchParams],
  );
  // 見出し・件数・一覧・関連求人は、結果が届いた条件（shownFilters）でそろえて切り替える。
  const {
    filters: shownFilters,
    jobs,
    ready,
    error,
  } = useJobSearchResults(urlFilters);
  const filterLabel = useMemo(
    () => getFilterLabel(shownFilters),
    [shownFilters],
  );

  return (
    <div className="min-w-0 max-w-full space-y-6">
      <JobFilterSearch
        appliedFilters={urlFilters}
        resultsPath={resultsPath}
      />

      {showJobList && (
      <section id="jobs-section" className={`min-w-0 max-w-full scroll-mt-20 ${luxurySectionDivider} pt-6`}>
        <div className="mb-4 flex min-w-0 items-start justify-between gap-3">
          <h2 className={`${luxurySectionHeading} min-w-0 flex-1 flex-wrap`}>
            {title}
            {filterLabel && (
              <span className="ml-2 break-words text-base font-normal text-gold-dark">
                （{filterLabel}）
              </span>
            )}
          </h2>
          <span className="shrink-0 text-sm text-muted">
            {jobs.length}件
          </span>
        </div>
        <JobList jobs={jobs} ready={ready} error={error} />
      </section>
      )}

      {/* 検索結果の取得を優先し、関連求人は結果が出てから読み込む */}
      <RelatedListingSections
        district={
          ready && shownFilters.districts.length === 1
            ? shownFilters.districts[0]
            : null
        }
        jobType={
          ready && shownFilters.jobTypes.length === 1
            ? shownFilters.jobTypes[0]
            : null
        }
      />
    </div>
  );
}
