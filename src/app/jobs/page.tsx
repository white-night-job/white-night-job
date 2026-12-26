import type { Metadata } from "next";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JobSearchSection } from "@/components/JobSearchSection";
import { JobsResultsHashScroll } from "@/components/JobsResultsHashScroll";
import { parseJobFiltersFromParams } from "@/lib/job-filters";
import { buildPageMetadata } from "@/lib/seo";
import { SITE_FORMAL_NAME } from "@/lib/site";

export const metadata: Metadata = buildPageMetadata(
  "札幌の夜職・体験入店求人一覧",
  "札幌エリアの夜職・体験入店求人一覧ページです。ガールズバー・コンカフェ・ラウンジ・ニュークラブなど、体入ホワイトナイト掲載の審査済み優良店をエリア・職種・待遇から比較できます。初めての方でも条件を見て、自分に合う働き方を探しやすい構成です。",
  "/jobs",
);

interface JobsPageProps {
  searchParams: Promise<{
    district?: string | string[];
    jobType?: string | string[];
    q?: string;
    minSalary?: string;
    benefit?: string | string[];
  }>;
}

export default async function JobsPage({ searchParams }: JobsPageProps) {
  const params = await searchParams;
  const filters = parseJobFiltersFromParams(params);

  return (
    <div className="mx-auto box-border w-full min-w-0 max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <Suspense fallback={null}>
        <JobsResultsHashScroll />
      </Suspense>
      <Breadcrumbs items={[{ label: "求人一覧" }]} />

      <div className="mb-6 min-w-0 max-w-full">
        <h1 className="font-serif text-2xl font-semibold text-charcoal sm:text-3xl">
          掲載中の求人を探す
        </h1>
        <p className="mt-2 text-sm text-muted">
          {SITE_FORMAL_NAME}に掲載中の、審査済み店舗の求人です。
        </p>
      </div>

      <div className="space-y-6">
        <JobSearchSection initialFilters={filters} title="掲載求人" />
      </div>
    </div>
  );
}
