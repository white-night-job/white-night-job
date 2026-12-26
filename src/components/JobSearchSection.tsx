"use client";

import { useEffect, useMemo, useState } from "react";
import type { JobFilters } from "@/types/job";
import {
  formatDistrictSelectionLabel,
  formatJobTypeSelectionLabel,
} from "@/lib/job-filters";
import { luxurySectionDivider, luxurySectionHeading } from "@/lib/luxury-styles";
import { JobCount } from "./JobCount";
import { JobFilterSearch } from "./JobFilterSearch";
import { JobList } from "./JobList";
import { RelatedListingSections } from "./RelatedListingSections";

type JobSearchSectionProps = {
  initialFilters: JobFilters;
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
  initialFilters,
  title,
  showJobList = true,
  resultsPath,
}: JobSearchSectionProps) {
  const [appliedFilters, setAppliedFilters] = useState<JobFilters>(initialFilters);
  const initialFiltersKey = JSON.stringify(initialFilters);
  const filterLabel = useMemo(
    () => getFilterLabel(appliedFilters),
    [appliedFilters],
  );

  useEffect(() => {
    setAppliedFilters(initialFilters);
    // URL の検索条件が変わったときだけ同期する。検索直後の onApply 結果は維持する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiltersKey]);

  return (
    <div className="min-w-0 max-w-full space-y-6">
      <JobFilterSearch
        appliedFilters={appliedFilters}
        onApply={setAppliedFilters}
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
            <JobCount filters={appliedFilters} />
          </span>
        </div>
        <JobList filters={appliedFilters} />
      </section>
      )}

      <RelatedListingSections
        district={
          appliedFilters.districts.length === 1
            ? appliedFilters.districts[0]
            : null
        }
        jobType={
          appliedFilters.jobTypes.length === 1
            ? appliedFilters.jobTypes[0]
            : null
        }
      />
    </div>
  );
}
