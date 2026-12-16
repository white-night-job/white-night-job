"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Clock,
  MapPin,
  Navigation,
  Sparkles,
  Users,
} from "lucide-react";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CompareButton } from "@/components/CompareButton";
import { CompareRelatedShops } from "@/components/CompareRelatedShops";
import { FavoriteButton } from "@/components/FavoriteButton";
import { GirlReviewsJumpCard, GirlReviewsSection, GIRL_REVIEWS_SECTION_ID } from "@/components/GirlReviewsSection";
import { SampleListingDetailNote } from "@/components/SampleListingNotice";
import { JobDetailMobileApplyBar } from "@/components/JobDetailMobileApplyBar";
import {
  JobDetailSectionNav,
  type JobDetailNavItem,
} from "@/components/JobDetailSectionNav";
import { JobDetailMapEmbed } from "@/components/JobDetailMapEmbed";
import { JobFaqSection } from "@/components/JobFaqSection";
import { JobHeroImage } from "@/components/JobHeroImage";
import { LineApplyButton, PhoneApplyButton } from "@/components/LineApplyButton";
import { SafetyBadge } from "@/components/SafetyBadge";
import {
  getBenefitCategoryGroups,
  getUncategorizedBenefits,
} from "@/data/benefits";
import { buildJobCardConditions } from "@/lib/job-card-conditions";
import {
  buildJobConditionRows,
} from "@/lib/job-conditions";
import {
  getDisplayJobFaqs,
  getDisplayStoreImages,
  hasRecruiterContent,
} from "@/lib/job-db";
import {
  buildJobRequirementBasicRows,
  hasJobRequirementsSection,
} from "@/lib/job-requirements-basics";
import { buildMapResultFromStoredCoords } from "@/lib/geocode-address";
import { hasInternalPreviousPage } from "@/lib/internal-navigation";
import { formatLocation } from "@/lib/job-storage";
import { luxuryBtnPrimary } from "@/lib/luxury-styles";
import {
  getPublishedSeoLandingByDistrictJobType,
} from "@/lib/seo-landing";
import {
  formatJobTypeSeoLabel,
  getSusukinoGirlsBarListingBackLink,
  isSusukinoGirlsBarJob,
} from "@/lib/susukino-seo";
import type { Job } from "@/types/job";
import type { GirlReview } from "@/types/girl-review";

const JD_ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true as const };

const JOB_DETAIL_TOP_ID = "jd-top";
const JOB_DETAIL_CONDITIONS_ID = "jd-conditions";
const JOB_DETAIL_FEATURES_ID = "jd-features";
const JOB_DETAIL_STORE_INFO_ID = "jd-store-info";
const JOB_DETAIL_PHOTOS_ID = "jd-photos";
const JOB_DETAIL_FAQ_ID = "jd-faq";
const JOB_DETAIL_RECRUITER_ID = "jd-recruiter";

function isHourlyPayLabel(label: string): boolean {
  return label === "本入時給" || label === "体入時給" || label === "時給";
}

/** 求人カードと同じ「体入ホワイトナイト限定」バナー */
function TrialExclusiveBanner({
  label,
  amountDisplay,
  value,
}: {
  label: string;
  amountDisplay?: string;
  value: string;
}) {
  return (
    <div
      className="relative mt-3 flex flex-col items-center justify-center overflow-hidden rounded-lg border border-gold/40 px-2 py-1.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
      style={{
        backgroundImage: [
          "radial-gradient(ellipse 75% 65% at 8% 18%, rgba(255,255,255,0.98) 0%, transparent 58%)",
          "radial-gradient(ellipse 70% 55% at 92% 22%, rgba(244,210,220,0.72) 0%, transparent 55%)",
          "radial-gradient(ellipse 65% 60% at 78% 88%, rgba(255,255,255,0.92) 0%, transparent 52%)",
          "radial-gradient(ellipse 60% 50% at 18% 82%, rgba(236,188,204,0.68) 0%, transparent 55%)",
          "radial-gradient(ellipse 50% 40% at 48% 48%, rgba(250,230,236,0.55) 0%, transparent 60%)",
          "linear-gradient(145deg, #fff9fb 0%, #f6e4eb 42%, #faf0f4 72%, #f3dce5 100%)",
        ].join(", "),
      }}
    >
      <span
        className="mb-1 h-px w-[min(11.5rem,78%)] bg-gradient-to-r from-transparent via-[#c4a574] to-transparent"
        aria-hidden
      />
      <p className="max-w-full text-[13px] font-bold leading-tight tracking-wide text-[#9a7a3a] sm:text-sm">
        {label}
      </p>
      <p className="mt-0.5 flex max-w-full min-w-0 flex-wrap items-baseline justify-center gap-x-1 leading-none">
        <span className="shrink-0 text-xs font-semibold text-[#b08d4a] sm:text-[13px]">
          体入時給
        </span>
        <span className="min-w-0 break-words font-serif text-[24px] font-bold tracking-wide text-[#8b6914] sm:text-[26px]">
          {amountDisplay || value}
        </span>
      </p>
      <span
        className="mt-1 h-px w-[min(11.5rem,78%)] bg-gradient-to-r from-transparent via-[#c4a574] to-transparent"
        aria-hidden
      />
    </div>
  );
}

const StoreImagesGallery = dynamic(
  () =>
    import("@/components/StoreImagesGallery").then((mod) => mod.StoreImagesGallery),
  {
    ssr: false,
    loading: () => (
      <div className="h-[150px] animate-pulse rounded-3xl border border-gold/15 bg-ivory/70" />
    ),
  },
);

const RecruiterMessageSection = dynamic(
  () =>
    import("@/components/RecruiterMessageSection").then(
      (mod) => mod.RecruiterMessageSection,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-28 animate-pulse rounded-2xl border border-gold/15 bg-ivory/70" />
    ),
  },
);

function sanitizeExternalHref(raw: string | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function PreviewBlockedButton({
  label,
  className,
  fullWidth,
  size = "md",
  onNotice,
  variant = "phone",
}: {
  label: string;
  className?: string;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  onNotice: () => void;
  variant?: "line" | "phone";
}) {
  const sizeClass =
    size === "lg"
      ? "apply-cta-btn apply-cta-btn--lg px-4 py-4 text-base sm:px-8 sm:text-lg"
      : size === "sm"
        ? "apply-cta-btn apply-cta-btn--sm px-4 py-2 text-sm"
        : "apply-cta-btn apply-cta-btn--md px-4 py-3 text-base sm:px-6";

  return (
    <button
      type="button"
      onClick={onNotice}
      className={`${
        variant === "line"
          ? "apply-cta-btn--line"
          : `apply-cta-btn--phone ${className ?? luxuryBtnPrimary}`
      } ${sizeClass} ${fullWidth ? "w-full" : ""}`}
    >
      {variant === "line" ? (
        <svg
          className="apply-cta-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden
        >
          <path
            d="M5.2 16.4c-1.15-1.05-1.85-2.5-1.85-4.15C3.35 8.1 7.15 5 12 5s8.65 3.1 8.65 7.25S16.85 19.5 12 19.5c-.85 0-1.65-.1-2.4-.3L4.6 21.2l.6-4.8z"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M8.2 11.2h7.6M8.2 14h5.2"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg
          className="apply-cta-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden
        >
          <path
            d="M8.1 3.8c.45-.45 1.2-.5 1.7-.12l2.05 1.55c.45.35.6 1 .35 1.5l-.85 1.55c-.2.35-.15.8.1 1.1l2.7 2.7c.3.3.75.35 1.1.1l1.55-.85c.5-.25 1.15-.1 1.5.35l1.55 2.05c.38.5.33 1.25-.12 1.7l-1.15 1.15c-.55.55-1.3.8-2.05.7-1.85-.25-3.95-1.45-5.95-3.45s-3.2-4.1-3.45-5.95c-.1-.75.15-1.5.7-2.05L8.1 3.8z"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}

function JobApplyButtons({
  job,
  preview,
  onPreviewNotice,
}: {
  job: Job;
  preview: boolean;
  onPreviewNotice: () => void;
}) {
  if (preview) {
    return (
      <div className="space-y-3">
        <PreviewBlockedButton
          label="LINEで相談・応募する"
          fullWidth
          size="lg"
          variant="line"
          onNotice={onPreviewNotice}
        />
        {job.phone && (
          <PreviewBlockedButton
            label="電話で相談・応募する"
            fullWidth
            size="lg"
            variant="phone"
            className={`border border-gold/40 ${luxuryBtnPrimary}`}
            onNotice={onPreviewNotice}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <LineApplyButton jobId={job.id} lineUrl={job.lineUrl} fullWidth size="lg" />
      {job.phone && (
        <PhoneApplyButton jobId={job.id} phone={job.phone} fullWidth size="lg" />
      )}
    </div>
  );
}

function FavoriteSlot({
  jobId,
  preview,
  onPreviewNotice,
  ready,
}: {
  jobId: string;
  preview: boolean;
  onPreviewNotice: () => void;
  ready: boolean;
}) {
  if (preview) {
    return (
      <button
        type="button"
        onClick={onPreviewNotice}
        className="rounded-full border border-gold/30 px-3 py-1.5 text-xs font-medium text-gold-dark"
      >
        ♡ お気に入り
      </button>
    );
  }
  if (!ready) {
    return (
      <span className="inline-flex min-h-8 min-w-[5.5rem] animate-pulse items-center justify-center rounded-full border border-gold/20 bg-ivory px-3 text-xs text-muted">
        …
      </span>
    );
  }
  return <FavoriteButton jobId={jobId} allowLineLoginRedirect />;
}

function JobDetailBackButton() {
  const router = useRouter();

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => {
          if (hasInternalPreviousPage()) {
            router.back();
            return;
          }
          router.push("/jobs");
        }}
        className="inline-flex min-h-10 items-center bg-transparent p-0 text-left text-sm font-medium text-gold-dark"
      >
        ← 前の画面へ戻る
      </button>
    </div>
  );
}

export function JobDetailView({
  job,
  preview = false,
  showBreadcrumbs = true,
  girlReviews = [],
}: {
  job: Job;
  preview?: boolean;
  showBreadcrumbs?: boolean;
  girlReviews?: GirlReview[];
}) {
  const [previewNotice, setPreviewNotice] = useState("");
  const [showExtras, setShowExtras] = useState(preview);
  const [favoritesReady, setFavoritesReady] = useState(preview);

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    const reveal = () => {
      if (!cancelled) setShowExtras(true);
    };
    const fav = () => {
      if (!cancelled) setFavoritesReady(true);
    };

    const extrasTimer = window.setTimeout(reveal, 0);
    const favTimer = window.setTimeout(fav, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(extrasTimer);
      window.clearTimeout(favTimer);
    };
  }, [preview, job.id]);

  function showPreviewNotice(message = "プレビュー中のため、この操作はできません。") {
    setPreviewNotice(message);
    window.setTimeout(() => setPreviewNotice(""), 2200);
  }

  const benefitGroups = getBenefitCategoryGroups(
    Array.isArray(job.benefits) ? job.benefits : [],
  );
  const otherBenefits = useMemo(() => {
    const listed = Array.isArray(job.otherBenefits) ? job.otherBenefits : [];
    const uncategorized = getUncategorizedBenefits(job.benefits);
    const merged: string[] = [];
    for (const item of [...listed, ...uncategorized]) {
      const value = String(item ?? "").trim();
      if (value && !merged.includes(value)) merged.push(value);
    }
    return merged;
  }, [job.otherBenefits, job.benefits]);
  const requirementBasicRows = useMemo(
    () => buildJobRequirementBasicRows(job),
    [job],
  );
  const conditionRows = buildJobConditionRows(job);
  const displayStoreImages = getDisplayStoreImages(job);
  const displayFaqs = getDisplayJobFaqs(job);
  const hasFaqSection = displayFaqs.length > 0;
  const trialExclusiveBanner = useMemo(() => {
    const { priorityRows } = buildJobCardConditions(job);
    return (
      priorityRows.find((row) => row.variant === "trialExclusive") ?? null
    );
  }, [job]);
  const hasBenefitsBlock =
    benefitGroups.length > 0 || otherBenefits.length > 0;
  const hasRequirementsSection = hasJobRequirementsSection(
    requirementBasicRows,
    benefitGroups.length,
    otherBenefits.length,
  );
  const aboutShopText = job.descriptionText?.trim() ?? "";
  const hasAboutShopSection = aboutShopText.length > 0;
  const hasReviewsSection = girlReviews.length > 0;
  const hasRecruiterSection = hasRecruiterContent(job);
  const navItems = useMemo(() => {
    /** 表示順・スクロール先: トップ → 店舗情報 → 給与形態 → 店内画像 → 口コミ → よくある質問 → 募集要項 */
    const items: JobDetailNavItem[] = [
      { id: JOB_DETAIL_TOP_ID, label: "トップ" },
      { id: JOB_DETAIL_STORE_INFO_ID, label: "店舗情報" },
    ];
    if (hasRecruiterSection) {
      items.push({ id: JOB_DETAIL_RECRUITER_ID, label: "担当者紹介" });
    }
    if (conditionRows.length > 0) {
      items.push({ id: JOB_DETAIL_CONDITIONS_ID, label: "給与形態" });
    }
    if (displayStoreImages.length > 0) {
      items.push({ id: JOB_DETAIL_PHOTOS_ID, label: "店内画像" });
    }
    if (hasReviewsSection) {
      items.push({ id: GIRL_REVIEWS_SECTION_ID, label: "口コミ" });
    }
    if (hasFaqSection) {
      items.push({ id: JOB_DETAIL_FAQ_ID, label: "よくある質問" });
    }
    if (hasRequirementsSection) {
      items.push({ id: JOB_DETAIL_FEATURES_ID, label: "募集要項" });
    }
    return items;
  }, [
    conditionRows.length,
    displayStoreImages.length,
    hasFaqSection,
    hasRecruiterSection,
    hasRequirementsSection,
    hasReviewsSection,
  ]);
  const isSusukinoGirlsBar = isSusukinoGirlsBarJob(job);
  const susukinoGirlsBarBackLink = isSusukinoGirlsBar
    ? getSusukinoGirlsBarListingBackLink(job.id)
    : null;
  const workHoursText = job.workHours?.trim() ?? "";
  const unsetLabel = "未設定";
  const sliderItems = [
    {
      label: "お店の雰囲気",
      leftLabel: "にぎやか",
      rightLabel: "落ち着いている",
      level: job.customerPersonalityLevel,
    },
    {
      label: "お客様の年齢層",
      leftLabel: "若い",
      rightLabel: "年配",
      level: job.customerAgeLevel,
    },
    {
      label: "来店傾向",
      leftLabel: "新規",
      rightLabel: "常連",
      level: job.customerRegularLevel,
    },
  ];
  const socialLinks = [
    {
      label: "X",
      href: job.xUrl,
      className: "border-black bg-black text-white hover:bg-zinc-900",
    },
    {
      label: "Instagram",
      href: job.instagramUrl,
      className:
        "border-pink-400 bg-gradient-to-r from-pink-500 via-fuchsia-500 to-purple-600 text-white hover:brightness-110",
    },
    {
      label: "TikTok",
      href: job.tiktokUrl,
      className:
        "border-cyan-300 bg-[linear-gradient(135deg,#000_0%,#111_48%,#25f4ee_49%,#25f4ee_52%,#fe2c55_53%,#fe2c55_56%,#000_57%)] text-white hover:brightness-110",
    },
    {
      label: "YouTube",
      href: job.youtubeUrl,
      className: "border-red-600 bg-red-600 text-white hover:bg-red-700",
    },
    {
      label: "Webサイト",
      href: job.websiteUrl,
      className:
        "border-gold bg-gradient-to-r from-gold to-gold-dark text-white hover:brightness-110",
    },
  ].flatMap((link) => {
    const href = sanitizeExternalHref(link.href);
    return href
      ? [{ label: link.label, href, className: link.className }]
      : [];
  });

  return (
    <div className="job-detail-shell job-detail-shell--mobile-apply job-detail-shell--mobile-wide mx-auto max-w-3xl px-2 py-6 sm:px-6 sm:py-8">
      {previewNotice && (
        <div className="fixed left-1/2 top-20 z-[120] w-[min(92vw,24rem)] -translate-x-1/2 rounded-2xl border border-gold/40 bg-charcoal px-4 py-3 text-center text-sm font-medium text-white shadow-2xl">
          {previewNotice}
        </div>
      )}

      {!preview && <JobDetailBackButton />}

      {showBreadcrumbs && (
        <Breadcrumbs
          items={(() => {
            if (preview) {
              return [
                { label: "求人一覧" },
                { label: `${job.shopName}の求人` },
              ];
            }

            const landing = getPublishedSeoLandingByDistrictJobType(
              job.district,
              job.jobType,
            );
            if (landing) {
              return [
                { label: "札幌", href: "/jobs" },
                {
                  label: landing.area.name,
                  href: landing.area.basePath,
                },
                {
                  label: isSusukinoGirlsBar
                    ? "ガールズバー求人"
                    : landing.breadcrumbLabel,
                  href: landing.path,
                },
                { label: job.shopName },
              ];
            }

            return [
              { label: "求人一覧", href: "/jobs" },
              ...(job.district === "すすきの"
                ? [
                    {
                      label: "すすきのの夜職求人",
                      href: "/sapporo/susukino",
                    },
                  ]
                : job.district === "琴似"
                  ? [
                      {
                        label: "琴似の夜職求人",
                        href: "/sapporo/kotoni",
                      },
                    ]
                  : []),
              { label: `${job.shopName}の求人` },
            ];
          })()}
        />
      )}
      <div className="job-detail-layout">
        <article className="job-detail-main rounded-2xl border border-gold/25 bg-white shadow-gold">
          <JobHeroImage shopName={job.shopName} imageUrl={job.imageUrl} />
          <JobDetailSectionNav
            items={navItems}
            observeKey={showExtras}
            onBeforeNavigate={(id) => {
              if (
                id === JOB_DETAIL_FEATURES_ID ||
                id === JOB_DETAIL_FAQ_ID ||
                id === JOB_DETAIL_STORE_INFO_ID ||
                id === JOB_DETAIL_RECRUITER_ID ||
                id === GIRL_REVIEWS_SECTION_ID
              ) {
                setShowExtras(true);
              }
            }}
          />
          <div
            id={JOB_DETAIL_TOP_ID}
            className="job-detail-anchor job-detail-pad border-b border-gold/20 py-4 sm:py-5"
          >
            <h1 className="sr-only">
              {isSusukinoGirlsBar
                ? `${job.shopName}のガールズバー求人`
                : `${job.shopName}の求人`}
            </h1>
            <SampleListingDetailNote />
            {job.introductionText ? (
              <div className="job-recommend-point">
                <div className="job-recommend-point-cloud">
                  <svg
                    className="job-recommend-point-cloud-svg"
                    viewBox="0 0 152 34"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    <defs>
                      <linearGradient
                        id="jobRecommendCloudGrad"
                        x1="8"
                        y1="2"
                        x2="144"
                        y2="32"
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop offset="0%" stopColor="#FFE9A3" />
                        <stop offset="48%" stopColor="#FFE3EF" />
                        <stop offset="100%" stopColor="#FFD0E5" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M7 23.5
                        C2.5 23.5 1 18.8 3.2 15.6
                        C1.1 12.2 4.2 7.8 9.5 7.4
                        C11.4 3.2 17.2 0.8 24.2 1.1
                        C28.4 0.1 34.2 0.4 39.2 2.6
                        C44.1 0.4 51.6 0.2 57.8 2.2
                        C63.6 0.3 71.4 0.7 77.6 3.4
                        C83.5 1.3 92.2 1.8 98.4 5.4
                        C105.2 4.2 113.4 6.8 116.6 12.2
                        C122.4 12.6 127.6 16.6 126.8 21.8
                        C130.8 24.2 131.8 29.2 128.2 31.6
                        C126.2 33.2 122.6 33.8 118.8 33.8
                        H20.2
                        C13.4 33.8 8.2 29.6 7 23.5 Z"
                      className="job-recommend-point-cloud-fill"
                      fill="url(#jobRecommendCloudGrad)"
                    />
                    <path
                      d="M7 23.5
                        C2.5 23.5 1 18.8 3.2 15.6
                        C1.1 12.2 4.2 7.8 9.5 7.4
                        C11.4 3.2 17.2 0.8 24.2 1.1
                        C28.4 0.1 34.2 0.4 39.2 2.6
                        C44.1 0.4 51.6 0.2 57.8 2.2
                        C63.6 0.3 71.4 0.7 77.6 3.4
                        C83.5 1.3 92.2 1.8 98.4 5.4
                        C105.2 4.2 113.4 6.8 116.6 12.2
                        C122.4 12.6 127.6 16.6 126.8 21.8
                        C130.8 24.2 131.8 29.2 128.2 31.6
                        C126.2 33.2 122.6 33.8 118.8 33.8
                        H20.2
                        C13.4 33.8 8.2 29.6 7 23.5 Z"
                      className="job-recommend-point-cloud-stroke"
                    />
                  </svg>
                  <span className="job-recommend-point-title">おすすめPoint</span>
                </div>
                <div className="job-recommend-point-content">
                  <div className="job-recommend-point-rule" aria-hidden />
                  <p className="job-recommend-point-body">{job.introductionText}</p>
                  <div className="job-recommend-point-rule" aria-hidden />
                </div>
              </div>
            ) : null}
            {trialExclusiveBanner ? (
              <TrialExclusiveBanner
                label={trialExclusiveBanner.label}
                amountDisplay={trialExclusiveBanner.amountDisplay}
                value={trialExclusiveBanner.value}
              />
            ) : null}
            <GirlReviewsJumpCard
              reviews={girlReviews}
              onNavigate={() => setShowExtras(true)}
            />
            {job.isVerified && (
              <div className="mt-3">
                <SafetyBadge />
              </div>
            )}
          </div>
          <div className="job-detail-pad space-y-6 py-6">
            {displayStoreImages.length > 0 ? (
              <div id={JOB_DETAIL_PHOTOS_ID} className="job-detail-anchor">
                <StoreImagesGallery
                  images={displayStoreImages}
                  shopName={job.shopName}
                />
              </div>
            ) : null}

            <div className="job-detail-apply-inline">
              <JobApplyButtons
                job={job}
                preview={preview}
                onPreviewNotice={() => showPreviewNotice()}
              />
            </div>

            {conditionRows.length > 0 ? (
              <section
                id={JOB_DETAIL_CONDITIONS_ID}
                className="job-detail-anchor jd-section jd-section--pay"
              >
                <h2 className="jd-section-title">
                  <span className="jd-section-title-mark" aria-hidden>
                    ◆
                  </span>
                  給与形態
                </h2>
                <dl className="jd-pay-grid">
                  {conditionRows.map((row) => {
                    const fullWidth =
                      row.label === "各種バック" ||
                      row.label === "体験入店の条件・注意事項";
                    const isPay = isHourlyPayLabel(row.label);
                    return (
                      <div
                        key={`${row.label}:${row.value}`}
                        className={`jd-pay-item${fullWidth ? " is-full" : ""}${isPay ? " is-pay" : ""}`}
                      >
                        <dt
                          className={
                            isPay ? "job-detail-pay-label" : "jd-pay-item-label"
                          }
                        >
                          {row.label}
                        </dt>
                        <dd
                          className={
                            isPay
                              ? "job-detail-pay-value"
                              : "jd-pay-item-value"
                          }
                        >
                          {row.value}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                {susukinoGirlsBarBackLink && !preview ? (
                  <p className="jd-section-note">
                    時給や待遇をほかの店舗とも比べたい場合は、
                    <Link
                      href={susukinoGirlsBarBackLink.href}
                      className="font-medium text-gold-dark underline-offset-2 hover:underline"
                    >
                      {susukinoGirlsBarBackLink.label}
                    </Link>
                    から公開中の求人を確認できます。
                  </p>
                ) : null}
              </section>
            ) : susukinoGirlsBarBackLink && !preview ? (
              <p className="text-sm leading-relaxed text-muted">
                ほかの店舗の条件も見たい場合は、
                <Link
                  href={susukinoGirlsBarBackLink.href}
                  className="font-medium text-gold-dark underline-offset-2 hover:underline"
                >
                  {susukinoGirlsBarBackLink.label}
                </Link>
                をご覧ください。
              </p>
            ) : null}

            {showExtras ? (
              <>
                {hasFaqSection ? (
                  <div id={JOB_DETAIL_FAQ_ID} className="job-detail-anchor">
                    <JobFaqSection job={job} />
                  </div>
                ) : null}
              </>
            ) : null}

            <GirlReviewsSection reviews={girlReviews} />

            {showExtras ? (
              <>
                {hasRequirementsSection ? (
                  <div
                    id={JOB_DETAIL_FEATURES_ID}
                    className="job-detail-anchor jd-section jd-section--req"
                  >
                    <h2 className="jd-section-title">
                      <span className="jd-section-title-mark" aria-hidden>
                        ◆
                      </span>
                      募集要項
                    </h2>
                    {requirementBasicRows.length > 0 ? (
                      <dl className="jd-req-basics">
                        {requirementBasicRows.map((row) => (
                          <div key={row.label} className="jd-req-basics-row">
                            <dt className="jd-req-basics-label">{row.label}</dt>
                            <dd className="jd-req-basics-value">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {hasBenefitsBlock ? (
                      <div className="jd-req-benefits">
                        <h3 className="jd-req-benefits-heading">待遇</h3>
                        {benefitGroups.length > 0 ? (
                          <div className="jd-req-groups">
                            {benefitGroups.map((group) => (
                              <div key={group.title} className="jd-req-group">
                                <h4 className="jd-req-group-title">
                                  {group.title === "お給料について"
                                    ? "お給料"
                                    : group.title}
                                </h4>
                                <ul className="jd-req-chips">
                                  {group.items.map((benefit) => (
                                    <li key={benefit} className="jd-req-chip">
                                      {benefit}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        {otherBenefits.length > 0 ? (
                          <div className="jd-req-other">
                            <h4 className="jd-req-group-title">その他待遇</h4>
                            <ul className="jd-req-chips">
                              {otherBenefits.map((benefit) => (
                                <li key={benefit} className="jd-req-chip">
                                  {benefit}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}

            {isSusukinoGirlsBar && workHoursText ? (
              <p className="text-sm leading-relaxed text-muted">
                <span className="font-medium text-charcoal">勤務時間：</span>
                {workHoursText}
              </p>
            ) : null}

            <section
              id={JOB_DETAIL_STORE_INFO_ID}
              className="job-detail-anchor jd-section jd-section--store"
            >
              <h2 className="jd-section-title">
                <span className="jd-section-title-mark" aria-hidden>
                  ◆
                </span>
                店舗情報
              </h2>
              <div className="jd-store-compact">
                <div className="jd-store-item">
                  <span className="jd-store-icon">
                    <Clock {...JD_ICON} />
                  </span>
                  <div className="jd-store-body">
                    <p className="jd-store-label">営業時間</p>
                    <p className="jd-store-value">
                      {job.businessHours || unsetLabel}
                    </p>
                  </div>
                </div>
                <div className="jd-store-item">
                  <span className="jd-store-icon">
                    <Users {...JD_ICON} />
                  </span>
                  <div className="jd-store-body">
                    <p className="jd-store-label">キャスト年齢</p>
                    <p className="jd-store-value">
                      {job.ageGroup || unsetLabel}
                    </p>
                  </div>
                </div>
              </div>
              {job.address ? (
                <div className="jd-store-item jd-store-item--full">
                  <span className="jd-store-icon">
                    <MapPin {...JD_ICON} />
                  </span>
                  <div className="jd-store-body">
                    <p className="jd-store-label">住所</p>
                    <p className="jd-store-value">{job.address}</p>
                    <JobDetailMapEmbed
                      address={job.address}
                      shopName={job.shopName}
                      jobId={job.id}
                      initialMap={(() => {
                        const stored = buildMapResultFromStoredCoords(job);
                        return stored?.provider === "google-embed"
                          ? stored
                          : null;
                      })()}
                      preview={preview}
                      onPreviewNotice={() =>
                        showPreviewNotice(
                          "プレビュー中のため、地図への移動はできません。",
                        )
                      }
                    />
                  </div>
                </div>
              ) : null}
              {job.access ? (
                <div className="jd-store-item jd-store-item--full">
                  <span className="jd-store-icon">
                    <Navigation {...JD_ICON} />
                  </span>
                  <div className="jd-store-body">
                    <p className="jd-store-label">アクセス</p>
                    <p className="jd-store-value jd-store-value--pre">
                      {job.access}
                    </p>
                  </div>
                </div>
              ) : null}
              {sliderItems.length > 0 ? (
                <div className="jd-store-sliders">
                  <p className="jd-store-sliders-heading">
                    <Sparkles {...JD_ICON} />
                    お店の雰囲気
                  </p>
                  {sliderItems.map((item) => {
                    const level = item.level;
                    const hasLevel = typeof level === "number" && level >= 1;
                    const markerPosition = hasLevel
                      ? `${((level - 1) / 4) * 100}%`
                      : "50%";

                    return (
                      <div key={item.label} className="jd-slider-row">
                        <p className="jd-slider-label">{item.label}</p>
                        <div className="relative mt-3 h-7">
                          <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gold/20">
                            <span className="absolute left-1/4 top-0 h-full w-px bg-white/80" />
                            <span className="absolute left-1/2 top-0 h-full w-px bg-white/80" />
                            <span className="absolute left-3/4 top-0 h-full w-px bg-white/80" />
                          </div>
                          {hasLevel ? (
                            <span
                              className="absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-gradient-to-br from-gold-light to-gold text-sm text-white shadow-[0_0_14px_rgba(201,169,98,0.4)]"
                              style={{ left: markerPosition }}
                            >
                              ★
                            </span>
                          ) : (
                            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-xs font-medium text-muted">
                              {unsetLabel}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex justify-between text-xs font-medium text-muted">
                          <span>{item.leftLabel}</span>
                          <span>{item.rightLabel}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </section>

            {showExtras ? (
              <>
                {hasRecruiterSection ? (
                  <div
                    id={JOB_DETAIL_RECRUITER_ID}
                    className="job-detail-anchor"
                  >
                    <RecruiterMessageSection job={job} />
                  </div>
                ) : null}
                {socialLinks.length > 0 && (
                  <section className="rounded-2xl border border-gold/20 bg-gradient-to-br from-ivory to-white p-3 sm:p-5">
                    <h2 className="mb-3 text-base font-semibold text-charcoal">
                      公式SNS
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {socialLinks.map((link) => (
                        <a
                          key={link.label}
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex min-h-12 items-center justify-center rounded-full border px-4 py-3 text-sm font-semibold shadow-md transition ${link.className}`}
                        >
                          {link.label}を見る
                        </a>
                      ))}
                    </div>
                  </section>
                )}
                {hasAboutShopSection ? (
                  <section
                    className="jd-about-shop"
                    aria-labelledby="jd-about-shop-heading"
                  >
                    <div className="jd-about-shop-glow" aria-hidden />
                    <div className="jd-about-shop-sparkles" aria-hidden>
                      <span className="jd-about-shop-spark jd-about-shop-spark--a">
                        ✦
                      </span>
                      <span className="jd-about-shop-spark jd-about-shop-spark--b">
                        ★
                      </span>
                      <span className="jd-about-shop-spark jd-about-shop-spark--c">
                        ✧
                      </span>
                      <span className="jd-about-shop-spark jd-about-shop-spark--d">
                        ✦
                      </span>
                      <span className="jd-about-shop-spark jd-about-shop-spark--e">
                        ★
                      </span>
                    </div>
                    <div className="jd-about-shop-inner">
                      <p className="jd-about-shop-eyebrow">SHOP STORY</p>
                      <h2
                        id="jd-about-shop-heading"
                        className="jd-about-shop-title"
                      >
                        <span className="jd-about-shop-title-star" aria-hidden>
                          ✦
                        </span>
                        どんなお店？
                        <span className="jd-about-shop-title-star" aria-hidden>
                          ✦
                        </span>
                      </h2>
                      <p className="jd-about-shop-body">{aboutShopText}</p>
                    </div>
                  </section>
                ) : null}
              </>
            ) : (
              <div className="space-y-3" aria-hidden>
                <div className="h-32 animate-pulse rounded-2xl border border-gold/15 bg-ivory/70" />
                <div className="h-24 animate-pulse rounded-2xl border border-gold/15 bg-ivory/70" />
              </div>
            )}

            <div className="job-detail-apply-inline">
              <JobApplyButtons
                job={job}
                preview={preview}
                onPreviewNotice={() => showPreviewNotice()}
              />
            </div>
          </div>
        </article>

        <aside className="job-detail-sticky-aside">
          <div className="rounded-2xl border border-gold/25 bg-white p-5 shadow-gold">
            <p className="font-serif text-lg font-semibold text-charcoal">
              {job.shopName}
            </p>
            <p className="mt-1 text-sm text-gold-dark">
              {formatLocation(job)} ·{" "}
              {getPublishedSeoLandingByDistrictJobType(
                job.district,
                job.jobType,
              )
                ? formatJobTypeSeoLabel(job.jobType)
                : job.jobType}
            </p>
            <p className="job-detail-salary-hero mt-3">{job.salary}</p>
            <div className="mt-4 flex items-center gap-2">
              <FavoriteSlot
                jobId={job.id}
                preview={preview}
                onPreviewNotice={() => showPreviewNotice()}
                ready={favoritesReady}
              />
              {preview ? (
                <button
                  type="button"
                  onClick={() => showPreviewNotice()}
                  className="rounded-full border border-gold/30 px-3 py-1.5 text-xs font-medium text-gold-dark"
                >
                  比較
                </button>
              ) : (
                <CompareButton jobId={job.id} variant="detail" />
              )}
            </div>
            <div className="mt-5">
              <JobApplyButtons
                job={job}
                preview={preview}
                onPreviewNotice={() => showPreviewNotice()}
              />
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted">
              LINE相談・電話応募はボタンからすぐできます。お気に入り登録で後から見返せます。
            </p>
          </div>
        </aside>
      </div>

      {!preview &&
      (() => {
        if (susukinoGirlsBarBackLink) {
          return (
            <p className="mt-6 text-sm text-muted">
              <Link
                href={susukinoGirlsBarBackLink.href}
                className="font-medium text-gold-dark underline-offset-2 hover:underline"
              >
                {susukinoGirlsBarBackLink.label}
              </Link>
            </p>
          );
        }
        const landing = getPublishedSeoLandingByDistrictJobType(
          job.district,
          job.jobType,
        );
        if (!landing) return null;
        return (
          <p className="mt-6 text-sm text-muted">
            <Link
              href={landing.path}
              className="font-medium text-gold-dark underline-offset-2 hover:underline"
            >
              {landing.listLinkLabel}
            </Link>
          </p>
        );
      })()}

      {!preview && <CompareRelatedShops job={job} />}

      <JobDetailMobileApplyBar
        job={job}
        preview={preview}
        favoritesReady={favoritesReady}
        onPreviewNotice={() => showPreviewNotice()}
      />
    </div>
  );
}
