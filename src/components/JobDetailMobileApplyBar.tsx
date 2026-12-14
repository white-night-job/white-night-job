"use client";

import { useEffect } from "react";
import { CompareButton } from "@/components/CompareButton";
import { FavoriteButton } from "@/components/FavoriteButton";
import { LineApplyButton, PhoneApplyButton } from "@/components/LineApplyButton";
import type { Job } from "@/types/job";

type JobDetailMobileApplyBarProps = {
  job: Job;
  preview: boolean;
  favoritesReady: boolean;
  onPreviewNotice: () => void;
};

export function JobDetailMobileApplyBar({
  job,
  preview,
  favoritesReady,
  onPreviewNotice,
}: JobDetailMobileApplyBarProps) {
  useEffect(() => {
    document.body.classList.add("job-detail-mobile-apply-visible");
    return () => {
      document.body.classList.remove("job-detail-mobile-apply-visible");
    };
  }, []);

  return (
    <div className="job-detail-mobile-apply-bar" role="region" aria-label="応募アクション">
      <div
        className={`job-detail-mobile-apply-inner${job.phone ? "" : " is-no-phone"}`}
      >
        <div className="job-detail-mobile-apply-compact">
          {preview ? (
            <button
              type="button"
              onClick={onPreviewNotice}
              className="job-detail-mobile-apply-compact-btn"
            >
              <span className="text-base leading-none" aria-hidden>
                ♡
              </span>
              <span>お気に入り</span>
            </button>
          ) : favoritesReady ? (
            <div className="job-detail-mobile-apply-compact-ready">
              <FavoriteButton
                jobId={job.id}
                allowLineLoginRedirect
                className="!h-8 !w-8 !shadow-none !text-sm"
              />
              <span className="job-detail-mobile-apply-compact-label">お気に入り</span>
            </div>
          ) : (
            <div className="job-detail-mobile-apply-compact-btn opacity-60" aria-hidden>
              <span className="text-base leading-none">♡</span>
              <span>お気に入り</span>
            </div>
          )}
        </div>

        <div className="job-detail-mobile-apply-compact">
          {preview ? (
            <button
              type="button"
              onClick={onPreviewNotice}
              className="job-detail-mobile-apply-compact-btn"
            >
              <span
                aria-hidden
                className="flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border border-gold/60 bg-white text-[9px] leading-none text-transparent"
              >
                ✓
              </span>
              <span>比較に追加</span>
            </button>
          ) : (
            <CompareButton
              jobId={job.id}
              variant="detail"
              className="job-detail-mobile-apply-compare-btn"
            />
          )}
        </div>

        <div className="job-detail-mobile-apply-cta">
          {preview ? (
            <button
              type="button"
              onClick={onPreviewNotice}
              className="apply-cta-btn apply-cta-btn--line job-detail-mobile-apply-line"
            >
              <span>LINE質問・応募</span>
            </button>
          ) : (
            <LineApplyButton
              jobId={job.id}
              lineUrl={job.lineUrl}
              label="LINE質問・応募"
              fullWidth
              size="md"
            />
          )}
        </div>

        {job.phone ? (
          <div className="job-detail-mobile-apply-cta">
            {preview ? (
              <button
                type="button"
                onClick={onPreviewNotice}
                className="apply-cta-btn apply-cta-btn--phone job-detail-mobile-apply-phone border border-gold/40 bg-gradient-to-r from-gold to-gold-dark text-white"
              >
                <span>電話質問・応募</span>
              </button>
            ) : (
              <PhoneApplyButton
                jobId={job.id}
                phone={job.phone}
                label="電話質問・応募"
                fullWidth
                size="md"
              />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
