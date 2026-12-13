"use client";

import { DraftPreviewSharePanel } from "@/components/DraftPreviewSharePanel";
import { JobDetailView } from "@/components/JobDetailView";
import { StoreInfoView } from "@/components/StoreInfoView";
import { isUncontractedPlan } from "@/lib/job-plan";
import { useEffect } from "react";
import type { GirlReview } from "@/types/girl-review";
import type { Job } from "@/types/job";

type JobListingPreviewProps = {
  job: Job;
  mode: "create" | "edit";
  /** publish = 公開確認 / draft = 下書き保存確認（この時点では未保存） */
  variant?: "publish" | "draft";
  /** 下書き公開は「掲載する」、公開済みの修正は「更新する」 */
  listingStatus?: "draft" | "published" | "paused";
  submitting?: boolean;
  girlReviews?: GirlReview[];
  onBack: () => void;
  onConfirm?: () => void;
  /** Defaults to「修正する」. View-only previews may pass e.g.「ダッシュボードに戻る」. */
  backLabel?: string;
  /** 管理者の下書きプレビュー共有（店舗向けURL発行） */
  enableDraftShare?: boolean;
  /** 共有紐付け用の求人ID（未保存下書きは null 可） */
  shareJobId?: string | null;
};

export function JobListingPreview({
  job,
  mode,
  variant = "publish",
  listingStatus,
  submitting = false,
  girlReviews = [],
  onBack,
  onConfirm,
  backLabel = "修正する",
  enableDraftShare = false,
  shareJobId = null,
}: JobListingPreviewProps) {
  const isDraftPreview = variant === "draft";
  const isViewOnly = onConfirm == null;
  const isStoreInfo = isUncontractedPlan(job.plan);
  const showSharePanel = enableDraftShare && isDraftPreview && !isViewOnly;
  const confirmLabel = isDraftPreview
    ? "この内容で下書き保存"
    : listingStatus === "published" ||
        (listingStatus == null && mode === "edit")
      ? "この内容で更新する"
      : "この内容で掲載する";
  const submittingLabel = isDraftPreview ? "保存中..." : "公開中...";

  useEffect(() => {
    document.body.classList.add("job-listing-preview-open");
    return () => {
      document.body.classList.remove("job-listing-preview-open");
    };
  }, []);

  return (
    <div
      className={`min-h-screen bg-[#f7f4ee] ${showSharePanel ? "pb-64 sm:pb-56" : "pb-28"}`}
    >
      <div className="sticky top-0 z-40 border-b border-gold/30 bg-charcoal/95 px-4 py-3 text-center text-white backdrop-blur">
        <p className="text-xs font-medium tracking-wide text-gold-light">
          {isViewOnly
            ? "求人プレビュー"
            : isDraftPreview
              ? "下書きプレビュー"
              : "掲載前プレビュー"}
        </p>
        <p className="mt-0.5 text-sm text-white/85">
          {isStoreInfo
            ? "一般ユーザーに表示される店舗情報ページと同じ見た目です（操作は無効）"
            : isDraftPreview
              ? "一般ユーザーに表示される求人詳細と同じ見た目です（操作は無効・まだ保存されていません）"
              : "一般ユーザーに表示される求人詳細と同じ見た目です（操作は無効）"}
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

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gold/30 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur">
        {showSharePanel ? (
          <DraftPreviewSharePanel
            job={job}
            jobId={shareJobId}
            girlReviews={girlReviews}
          />
        ) : null}
        <div className="mx-auto flex max-w-3xl flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onBack}
            disabled={submitting}
            className="rounded-full border border-gold/40 px-5 py-3 text-sm font-semibold text-charcoal hover:bg-ivory disabled:opacity-60"
          >
            {backLabel}
          </button>
          {onConfirm ? (
            <button
              type="button"
              onClick={onConfirm}
              disabled={submitting}
              className="rounded-full bg-gradient-to-r from-gold to-gold-dark px-5 py-3 text-sm font-semibold text-white shadow-gold disabled:opacity-60"
            >
              {submitting ? submittingLabel : confirmLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
