"use client";

import Link from "next/link";
import { CompareButton } from "@/components/CompareButton";
import { FavoriteButton } from "@/components/FavoriteButton";
import { JobImpressionTracker } from "@/components/JobImpressionTracker";
import {
  isPremiumTheme,
  luxuryMetalBtn,
  luxurySalaryBadge,
  type LuxuryTheme,
} from "@/lib/luxury-styles";
import { formatLocation } from "@/lib/job-storage";
import { shopCardDomId } from "@/lib/shop-card-id";
import { IMAGE_ALT_BRAND, SHOW_SAMPLE_LISTINGS } from "@/lib/site";
import type { Job } from "@/types/job";
import { JobDetailPrefetch } from "@/components/JobDetailPrefetch";
import { SampleListingBadge } from "@/components/SampleListingNotice";
import {
  isUncontractedPlan,
  UNCONTRACTED_PUBLIC_LABEL,
} from "@/lib/job-plan";

type CompactJobCardProps = {
  job: Job;
  theme?: LuxuryTheme;
  badge?: "new" | "pickup" | "new-open";
  /** 検索結果の下に出る関連求人では、画面外の画像を後回しにする。 */
  imageLoading?: "lazy";
};

/**
 * カード用の給与表示。「時給 時給2000円〜」のように見出しと値で
 * 「時給」が重複しないよう、値の先頭の給与種別を見出しに寄せる。
 * 数字部分だけを大きく表示するため、前後（約・円〜など）も分けて返す。
 */
function splitSalaryForCard(salary: string): {
  label: string;
  prefix: string;
  amount: string;
  suffix: string;
  text: string;
} {
  const raw = salary.trim();
  const kind = raw.match(/^(時給|日給|月給|年収)[\s:：]*(.*)$/);
  const label = kind ? kind[1] : "時給";
  const value = (kind ? kind[2] : raw).trim();
  const parts = value.match(/^([^\d]*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!parts) {
    return { label, prefix: "", amount: "", suffix: "", text: value || raw };
  }
  return {
    label,
    prefix: parts[1].trim(),
    amount: parts[2],
    suffix: parts[3].trim(),
    text: value,
  };
}

function RatingStar({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={`listing-card-star${filled ? "" : " is-empty"}`}
    >
      <path
        fill="currentColor"
        d="M12 2.6l2.72 5.51 6.08.88-4.4 4.29 1.04 6.06L12 16.48l-5.44 2.86 1.04-6.06-4.4-4.29 6.08-.88L12 2.6z"
      />
    </svg>
  );
}

/** 店名直下の口コミ評価。口コミがない店舗は「口コミ募集中」。 */
function ListingCardRating({
  summary,
}: {
  summary: { average: number; count: number };
}) {
  if (summary.count <= 0) {
    return (
      <p className="listing-card-rating">
        <span className="listing-card-rating-empty">口コミ募集中</span>
      </p>
    );
  }
  // 求人詳細（GirlReviewsJumpCard）と同じ：星は四捨五入で1〜5、点数は小数1桁
  const stars = Math.min(5, Math.max(1, Math.round(summary.average)));
  const score = summary.average.toFixed(1);
  return (
    <p
      className="listing-card-rating"
      aria-label={`口コミ評価 ${score} / 5（${summary.count}件）`}
    >
      <span className="listing-card-stars" aria-hidden>
        {Array.from({ length: 5 }, (_, index) => (
          <RatingStar key={index} filled={index < stars} />
        ))}
      </span>
      <span className="listing-card-rating-score" aria-hidden>
        {score}
      </span>
      <span className="listing-card-rating-count" aria-hidden>
        （{summary.count}件）
      </span>
    </p>
  );
}

function ListingBadge({
  badge,
  offsetForSample,
}: {
  badge: "new" | "pickup" | "new-open";
  offsetForSample?: boolean;
}) {
  const label =
    badge === "pickup" ? "PICK UP" : badge === "new-open" ? "NEW OPEN" : "NEW";
  const className =
    badge === "pickup"
      ? "listing-card-badge-pickup"
      : badge === "new-open"
        ? "listing-card-badge-new-open"
        : "listing-card-badge-new";

  return (
    <span
      className={`listing-card-badge ${className}${
        offsetForSample ? " is-below-sample" : ""
      }`}
    >
      {label}
    </span>
  );
}

export function CompactJobCard({
  job,
  theme = "light",
  badge,
  imageLoading,
}: CompactJobCardProps) {
  const isPremium = isPremiumTheme(theme);
  const cardId = shopCardDomId(job.id, badge);
  const detailHref = `/jobs/${job.id}`;
  const showSample = SHOW_SAMPLE_LISTINGS;
  const storeInfoOnly = isUncontractedPlan(job.plan);

  if (isPremium) {
    const salary = !storeInfoOnly ? splitSalaryForCard(job.salary) : null;
    // 求人詳細の「女の子からの評価」と同じ口コミデータ（一覧APIが一括付与）。
    // 取得できなかった場合（undefined）は評価行自体を出さない。
    const reviewSummary = !storeInfoOnly ? job.girlReviewSummary : undefined;

    return (
      <JobImpressionTracker jobId={job.id} className="h-full">
      <article id={cardId} className="listing-job-card relative">
        <JobDetailPrefetch jobId={job.id} />
        {/* お気に入り＝画像右上 / 比較＝画像右下 / バッジ＝画像左上：互いに重ならない配置 */}
        <div className="listing-card-fav">
          <FavoriteButton
            jobId={job.id}
            allowLineLoginRedirect
            className="!h-8 !w-8 !text-base"
          />
        </div>
        {!storeInfoOnly ? (
          <div className="listing-card-compare">
            <CompareButton
              jobId={job.id}
              className="!gap-1 !px-2 !py-1 !text-[10px]"
            />
          </div>
        ) : null}
        {storeInfoOnly ? (
          <span className="absolute left-2 top-2 z-10 rounded-full border border-[#c4a574]/70 bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#8b6f3e]">
            {UNCONTRACTED_PUBLIC_LABEL}
          </span>
        ) : null}
        {showSample ? <SampleListingBadge /> : null}
        {!storeInfoOnly && badge && (
          <ListingBadge badge={badge} offsetForSample={showSample} />
        )}

        <Link href={detailHref} scroll={false} prefetch className="flex flex-1 flex-col">
          {job.imageUrl ? (
            <div className="listing-card-image">
              <img
                loading={imageLoading}
                src={job.imageUrl}
                alt={`${job.shopName}の${storeInfoOnly ? "店舗情報" : "求人"}｜${IMAGE_ALT_BRAND}`}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="listing-card-image listing-card-image-placeholder">
              <p className="font-serif text-sm font-semibold tracking-[0.18em] text-[#c4a574]">
                White Night
              </p>
            </div>
          )}

          <div className="listing-card-body">
            <h3 className="listing-card-name">{job.shopName}</h3>
            {reviewSummary ? <ListingCardRating summary={reviewSummary} /> : null}
            <p className="listing-card-meta">
              <span>{formatLocation(job)}</span>
              <span className="listing-card-meta-tag">{job.jobType}</span>
            </p>
            {salary ? (
              <p className="listing-card-pay">
                <span className="listing-card-pay-label">{salary.label}</span>
                {salary.amount ? (
                  <span>
                    {salary.prefix ? (
                      <span className="listing-card-pay-unit">{salary.prefix}</span>
                    ) : null}
                    <span className="listing-card-pay-amount">{salary.amount}</span>
                    {salary.suffix ? (
                      <span className="listing-card-pay-unit">{salary.suffix}</span>
                    ) : null}
                  </span>
                ) : (
                  <span className="listing-card-pay-text">{salary.text}</span>
                )}
              </p>
            ) : (
              <p className="listing-card-hours line-clamp-2">
                <span className="listing-card-hours-label">営業時間 </span>
                {job.businessHours?.trim() || "情報なし"}
              </p>
            )}
            <span className="listing-card-link">
              {storeInfoOnly ? "店舗情報を見る" : "求人詳細を見る"}
            </span>
          </div>
        </Link>
      </article>
      </JobImpressionTracker>
    );
  }

  return (
    <JobImpressionTracker jobId={job.id} className="h-full">
    <article
      id={cardId}
      className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-gold/45 bg-gradient-to-br from-white via-ivory to-champagne shadow-luxury transition-transform duration-300 hover:-translate-y-0.5"
    >
      <JobDetailPrefetch jobId={job.id} />
      <div className="absolute right-2 top-2 z-10 flex items-center gap-1.5">
        {!storeInfoOnly ? <CompareButton jobId={job.id} /> : null}
        <FavoriteButton jobId={job.id} allowLineLoginRedirect />
      </div>
      {storeInfoOnly ? (
        <span className="absolute left-2 top-2 z-10 rounded-full border border-gold/40 bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-gold-dark">
          {UNCONTRACTED_PUBLIC_LABEL}
        </span>
      ) : null}
      {showSample ? <SampleListingBadge /> : null}
      {!storeInfoOnly && badge && (
        <ListingBadge badge={badge} offsetForSample={showSample} />
      )}

      <Link href={detailHref} scroll={false} prefetch className="flex flex-1 flex-col">
        {job.imageUrl ? (
          <div className="overflow-hidden ring-1 ring-gold/40 ring-inset">
            <img
              src={job.imageUrl}
              alt={`${job.shopName}の${storeInfoOnly ? "店舗情報" : "求人"}｜${IMAGE_ALT_BRAND}`}
              className="h-28 w-full rounded-xl object-cover sm:h-32"
            />
          </div>
        ) : (
          <div className="flex h-28 w-full items-center justify-center rounded-xl bg-gradient-to-br from-ivory via-champagne to-gold-mid ring-2 ring-gold/50 ring-inset sm:h-32">
            <p className="font-serif text-sm font-semibold tracking-[0.18em] text-gradient-gold">
              White Night
            </p>
          </div>
        )}

        <div className="relative flex flex-1 flex-col p-3">
          <h3 className="line-clamp-2 font-serif text-lg font-semibold leading-snug text-charcoal">
            {job.shopName}
          </h3>
          <dl className="mt-2 space-y-1 text-xs">
            <div className="flex gap-1.5">
              <dt className="shrink-0 font-semibold text-muted">エリア</dt>
              <dd className="line-clamp-1 text-muted">{formatLocation(job)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="shrink-0 font-semibold text-muted">職種</dt>
              <dd className="line-clamp-1 text-muted">{job.jobType}</dd>
            </div>
            {!storeInfoOnly ? (
              <div className="flex items-center gap-1.5">
                <dt className="shrink-0 font-semibold text-gold-dark">時給</dt>
                <dd>
                  <span className={luxurySalaryBadge}>{job.salary}</span>
                </dd>
              </div>
            ) : (
              <div className="flex gap-1.5">
                <dt className="shrink-0 font-semibold text-gold-dark">営業時間</dt>
                <dd className="line-clamp-1 text-muted">
                  {job.businessHours?.trim() || "情報なし"}
                </dd>
              </div>
            )}
          </dl>
          <span
            className={`mt-auto inline-flex min-h-9 items-center justify-center rounded-full px-3 pt-3 text-center text-xs ${luxuryMetalBtn}`}
          >
            {storeInfoOnly ? "店舗情報を見る" : "求人詳細を見る"}
          </span>
        </div>
      </Link>
    </article>
    </JobImpressionTracker>
  );
}
