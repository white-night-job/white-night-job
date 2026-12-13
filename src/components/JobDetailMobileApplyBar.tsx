"use client";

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
  return (
    <div className="job-detail-mobile-apply-bar" role="region" aria-label="応募アクション">
      <div className="job-detail-mobile-apply-inner">
        <div className="job-detail-mobile-apply-fav">
          {preview ? (
            <button
              type="button"
              onClick={onPreviewNotice}
              className="job-detail-mobile-apply-fav-btn"
            >
              <span className="text-base leading-none" aria-hidden>
                ♡
              </span>
              <span>お気に入り</span>
            </button>
          ) : favoritesReady ? (
            <div className="job-detail-mobile-apply-fav-ready">
              <FavoriteButton
                jobId={job.id}
                allowLineLoginRedirect
                className="!h-9 !w-9 !text-base"
              />
              <span className="job-detail-mobile-apply-fav-label">お気に入り</span>
            </div>
          ) : (
            <div className="job-detail-mobile-apply-fav-btn opacity-60" aria-hidden>
              <span className="text-base leading-none">♡</span>
              <span>お気に入り</span>
            </div>
          )}
        </div>

        <div className="job-detail-mobile-apply-cta">
          {preview ? (
            <button
              type="button"
              onClick={onPreviewNotice}
              className="apply-cta-btn apply-cta-btn--line job-detail-mobile-apply-line"
            >
              <span>LINE応募</span>
            </button>
          ) : (
            <LineApplyButton
              jobId={job.id}
              lineUrl={job.lineUrl}
              label="LINE応募"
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
                <span>電話応募</span>
              </button>
            ) : (
              <PhoneApplyButton
                jobId={job.id}
                phone={job.phone}
                label="電話応募"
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
