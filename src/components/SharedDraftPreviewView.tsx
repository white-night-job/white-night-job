"use client";

import { JobDetailView } from "@/components/JobDetailView";
import { StoreInfoView } from "@/components/StoreInfoView";
import { isUncontractedPlan } from "@/lib/job-plan";
import { useEffect } from "react";
import type { GirlReview } from "@/types/girl-review";
import type { Job } from "@/types/job";

type SharedDraftPreviewViewProps = {
  job: Job;
  girlReviews?: GirlReview[];
};

/** 店舗担当者向け：閲覧のみの下書きプレビュー */
export function SharedDraftPreviewView({
  job,
  girlReviews = [],
}: SharedDraftPreviewViewProps) {
  const isStoreInfo = isUncontractedPlan(job.plan);

  useEffect(() => {
    document.body.classList.add("job-listing-preview-open");
    return () => {
      document.body.classList.remove("job-listing-preview-open");
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#f7f4ee] pb-8">
      <div className="sticky top-0 z-40 border-b border-gold/30 bg-charcoal/95 px-4 py-3 text-center text-white backdrop-blur">
        <p className="text-xs font-medium tracking-wide text-gold-light">
          下書きプレビュー（共有）
        </p>
        <p className="mt-0.5 text-sm text-white/85">
          掲載前の内容確認用です。閲覧のみ可能で、編集や応募はできません。
        </p>
      </div>

      {isStoreInfo ? (
        <StoreInfoView job={job} preview />
      ) : (
        <JobDetailView
          job={job}
          preview
          showBreadcrumbs={false}
          girlReviews={girlReviews}
        />
      )}
    </div>
  );
}
