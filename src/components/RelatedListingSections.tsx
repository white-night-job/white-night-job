"use client";

import { useEffect, useMemo, useState } from "react";
import { CompactJobCard } from "@/components/CompactJobCard";
import { emptyJobFilters } from "@/lib/job-filters";
import { loadJobs } from "@/lib/job-search-client";
import { JOBS_UPDATED_EVENT } from "@/lib/job-storage";
import {
  canShowRelatedListingSections,
  relatedOtherAreasSameTypeHeading,
  relatedSameAreaOtherTypesHeading,
} from "@/lib/related-listing-jobs";
import type { District, Job, JobType } from "@/types/job";

type RelatedListingSectionsProps = {
  district: string | null | undefined;
  jobType: string | null | undefined;
};

function RelatedListingCarousel({
  headingId,
  title,
  jobs,
}: {
  headingId: string;
  title: string;
  jobs: Job[];
}) {
  return (
    <section className="mt-10" aria-labelledby={headingId}>
      <h2
        id={headingId}
        className="font-serif text-xl font-semibold text-charcoal"
      >
        {title}
      </h2>
      <div className="listing-carousel mt-4">
        <div className="listing-carousel-fade listing-carousel-fade-left" aria-hidden />
        <div className="listing-carousel-fade listing-carousel-fade-right" aria-hidden />
        <div className="listing-carousel-track">
          <div className="listing-carousel-grid">
            {jobs.map((job) => (
              <div key={job.id} className="listing-carousel-item snap-start">
                <CompactJobCard job={job} theme="premium" imageLoading="lazy" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function RelatedListingSections({
  district,
  jobType,
}: RelatedListingSectionsProps) {
  const enabled = canShowRelatedListingSections(district, jobType);
  const resolvedDistrict = enabled ? (district as District) : null;
  const resolvedJobType = enabled ? (jobType as JobType) : null;
  const [sameAreaJobs, setSameAreaJobs] = useState<Job[]>([]);
  const [otherAreaJobs, setOtherAreaJobs] = useState<Job[]>([]);
  const [ready, setReady] = useState(!enabled);

  const sameAreaHeading = useMemo(
    () =>
      resolvedDistrict
        ? relatedSameAreaOtherTypesHeading(resolvedDistrict)
        : "",
    [resolvedDistrict],
  );
  const otherAreaHeading = useMemo(
    () =>
      resolvedDistrict && resolvedJobType
        ? relatedOtherAreasSameTypeHeading(resolvedDistrict, resolvedJobType)
        : "",
    [resolvedDistrict, resolvedJobType],
  );

  useEffect(() => {
    if (!resolvedDistrict || !resolvedJobType) {
      setSameAreaJobs([]);
      setOtherAreaJobs([]);
      setReady(true);
      return;
    }

    let cancelled = false;

    const load = () => {
      Promise.all([
        loadJobs({
          ...emptyJobFilters(),
          districts: [resolvedDistrict],
        }),
        loadJobs({
          ...emptyJobFilters(),
          jobTypes: [resolvedJobType],
        }),
      ])
        .then(([districtJobs, jobTypeJobs]) => {
          if (cancelled) return;
          setSameAreaJobs(
            districtJobs.filter((job) => job.jobType !== resolvedJobType),
          );
          setOtherAreaJobs(
            jobTypeJobs.filter((job) => job.district !== resolvedDistrict),
          );
        })
        .catch(() => {
          if (cancelled) return;
          setSameAreaJobs([]);
          setOtherAreaJobs([]);
        })
        .finally(() => {
          if (!cancelled) setReady(true);
        });
    };

    setReady(false);
    load();
    window.addEventListener(JOBS_UPDATED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(JOBS_UPDATED_EVENT, load);
    };
  }, [resolvedDistrict, resolvedJobType]);

  if (!enabled || !ready) return null;

  const showSameArea = sameAreaJobs.length > 0;
  const showOtherAreas = otherAreaJobs.length > 0;
  if (!showSameArea && !showOtherAreas) return null;

  return (
    <div className="min-w-0 max-w-full">
      {showSameArea ? (
        <RelatedListingCarousel
          headingId="related-same-area-other-types"
          title={sameAreaHeading}
          jobs={sameAreaJobs}
        />
      ) : null}
      {showOtherAreas ? (
        <RelatedListingCarousel
          headingId="related-other-areas-same-type"
          title={otherAreaHeading}
          jobs={otherAreaJobs}
        />
      ) : null}
    </div>
  );
}
