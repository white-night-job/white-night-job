"use client";

import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Eye,
  Flag,
  Target,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MonthlyApplicationChart } from "@/components/MonthlyApplicationChart";
import { ShopMonthlyImpressionBarChart } from "@/components/ShopMonthlyImpressionBarChart";
import {
  fetchImprovementReport,
  readCachedImprovementReport,
  writeCachedImprovementReport,
} from "@/lib/improvement-report-client";
import type { MonthlyApplicationBucket } from "@/lib/job-applications";
import type {
  AdvicePriorityLevel,
  ImprovementAdvice,
  ShopImprovementReport as ReportPayload,
  ShopLightAnalyticsSummary,
} from "@/lib/shop-improvement-report";
import type { JobPlan } from "@/lib/job-plan";
import type { PremiumSectionAudit } from "@/lib/shop-premium-audit";

type ShopImprovementReportProps = {
  /** 月間応募数グラフ用。ダッシュボードが deferred API で取得済みのデータを受け取り、二重取得しない。 */
  monthlyApplications: MonthlyApplicationBucket[];
  monthlyApplicationsLoading: boolean;
  /** 見出しの初期表示用。実際の表示内容はサーバーのプラン判定（APIレスポンス）に従う。 */
  lightPlan: boolean;
  jobPlan: JobPlan;
  /** 前回の分析結果を即表示するための保存キー（店舗ごと）。未確定の間は null。 */
  jobId?: string | null;
};

const REPORT_LOAD_ERROR_MESSAGE =
  "レポートを読み込めませんでした。時間をおいて再度お試しください";

function formatCount(value: number): string {
  return value.toLocaleString("ja-JP");
}

function formatSignedCount(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("ja-JP")}`;
}

function formatSignedPoint(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value}pt`;
}

function diffToneClass(value: number): string {
  if (value > 0) return "text-[#047a3b]";
  if (value < 0) return "text-red-600";
  return "text-muted";
}

function ReportSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="h-20 animate-pulse rounded-xl border border-gold/15 bg-ivory/60"
          />
        ))}
      </div>
      <div className="h-24 animate-pulse rounded-xl border border-gold/15 bg-ivory/60" />
      <div className="h-40 animate-pulse rounded-xl border border-gold/15 bg-ivory/60" />
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-gold/20 bg-ivory/50 p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-serif text-xl font-semibold text-charcoal sm:text-2xl">
        {formatCount(value)}
        <span className="ml-1 font-sans text-sm font-medium text-muted">回</span>
      </p>
    </div>
  );
}

function RateCard({
  label,
  value,
  description,
}: {
  label: string;
  value: number;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-gold/20 bg-white p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-serif text-xl font-semibold text-charcoal sm:text-2xl">
        {value}
        <span className="ml-0.5 font-sans text-sm font-medium text-muted">%</span>
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted">{description}</p>
    </div>
  );
}

function AdviceBlock({
  title,
  tone,
  items,
  emptyText,
}: {
  title: string;
  tone: "good" | "issue" | "action";
  items: string[];
  emptyText: string;
}) {
  const toneClass =
    tone === "good"
      ? "border-[#047a3b]/25 bg-[#047a3b]/5"
      : tone === "issue"
        ? "border-amber-300/60 bg-amber-50"
        : "border-gold/30 bg-ivory/60";

  return (
    <div className={`rounded-xl border p-4 ${toneClass}`}>
      <h4 className="text-sm font-semibold text-charcoal">{title}</h4>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {items.map((item) => (
            <li
              key={item}
              className="flex gap-2 text-sm leading-relaxed text-charcoal"
            >
              <span aria-hidden="true" className="text-gold-dark">
                ・
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const PRIORITY_LABEL: Record<AdvicePriorityLevel, string> = {
  high: "高",
  medium: "中",
  low: "低",
};

function groupAdvicesByPriority(advices: ImprovementAdvice[]) {
  const groups: Record<AdvicePriorityLevel, ImprovementAdvice[]> = {
    high: [],
    medium: [],
    low: [],
  };
  for (const advice of advices) {
    groups[advice.priorityLevel].push(advice);
  }
  return groups;
}

const PRIORITY_STYLE: Record<
  AdvicePriorityLevel,
  {
    bar: string;
    text: string;
    badge: string;
    soft: string;
    border: string;
    label: string;
  }
> = {
  high: {
    bar: "bg-red-500",
    text: "text-red-700",
    badge: "border-red-200 bg-red-50 text-red-700",
    soft: "bg-red-50",
    border: "border-red-200",
    label: "text-red-700",
  },
  medium: {
    bar: "bg-orange-500",
    text: "text-orange-700",
    badge: "border-orange-200 bg-orange-50 text-orange-700",
    soft: "bg-orange-50",
    border: "border-orange-200",
    label: "text-orange-700",
  },
  low: {
    bar: "bg-blue-500",
    text: "text-blue-700",
    badge: "border-blue-200 bg-blue-50 text-blue-700",
    soft: "bg-blue-50",
    border: "border-blue-200",
    label: "text-blue-700",
  },
};

const PRIORITY_RANK: Record<AdvicePriorityLevel, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/** 数値＋単位（%・件・枚など）を大きく太字にする */
const NUMBER_PATTERN =
  /(\d[\d,]*(?:\.\d+)?\s?(?:%|件|枚|文字|回|日|位|pt))/g;

function HighlightNumbers({
  text,
  className,
}: {
  text: string;
  className: string;
}) {
  const parts = text.split(NUMBER_PATTERN);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <strong
            key={index}
            className={`mx-0.5 text-base font-extrabold tabular-nums sm:text-lg ${className}`}
          >
            {part}
          </strong>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function PriorityBadge({ level }: { level: AdvicePriorityLevel }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${PRIORITY_STYLE[level].badge}`}
    >
      <Flag className="h-3 w-3" aria-hidden="true" />
      優先度 {PRIORITY_LABEL[level]}
    </span>
  );
}

/** 提案IDから見出しを決める（分析ロジックは変更しない） */
function adviceTitle(id: string): string {
  if (/^main-image/.test(id)) return "トップ画像を見直す";
  if (/^line-url/.test(id)) return "LINE応募URLを登録する";
  if (/^line-cta/.test(id)) return "LINE応募への誘導を強める";
  if (/^maintain/.test(id)) return "現在の導線を維持する";
  if (/^boost|^impressions-down-boost/.test(id)) return "上位表示で露出を増やす";
  if (/^rank-ok/.test(id)) return "検索条件との一致を確認する";
  if (/^stale-update/.test(id)) return "求人情報を更新する";
  if (/^store-images|^photos-for-apply/.test(id)) return "店内画像を追加する";
  if (/^salary/.test(id)) return "時給を入力する";
  if (/^introduction/.test(id)) return "紹介文を充実させる";
  if (/^title-image/.test(id)) return "一覧のタイトル・画像を見直す";
  if (/^girl-reviews-high-avg/.test(id)) return "高評価の口コミをさらに増やす";
  if (/^girl-reviews/.test(id)) return "女の子の口コミを増やす";
  if (/^benefits/.test(id)) return "待遇項目を追加する";
  if (/^description/.test(id)) return "「どんなお店？」を入力する";
  if (/^access-hours/.test(id)) return "営業時間・アクセスを入力する";
  if (/^apply-content|^zero-apply/.test(id)) return "応募につながる内容を見直す";
  return "改善ポイント";
}

function splitSentences(value: string): string[] {
  return value
    .split(/(?<=。)/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function AdviceBlock2({
  icon,
  label,
  labelClass,
  boxClass,
  children,
}: {
  icon: ReactNode;
  label: string;
  labelClass: string;
  boxClass: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-2.5 sm:p-3 ${boxClass}`}>
      <p
        className={`flex items-center gap-1.5 text-xs font-bold ${labelClass}`}
      >
        {icon}
        {label}
      </p>
      <div className="mt-1 text-sm leading-relaxed text-charcoal">
        {children}
      </div>
    </div>
  );
}

function ConcreteAdviceList({
  advices,
  applyTotal,
}: {
  advices: ImprovementAdvice[];
  applyTotal: number;
}) {
  if (advices.length === 0) {
    return (
      <p className="mt-2 text-sm text-muted">
        {applyTotal === 0
          ? "応募が発生していません。求人内容・待遇・口コミ・応募導線の見直しを優先してください。"
          : "大きな改善提案はありません。現状維持で問題ありません。"}
      </p>
    );
  }

  // 複数のカードで同じ説明文（例：応募状況の説明）を繰り返さない
  const shownSentences = new Set<string>();

  return (
    <ol className="mt-3 space-y-3">
      {advices.map((advice, index) => {
        const style = PRIORITY_STYLE[advice.priorityLevel];
        const sentences = splitSentences(advice.issue);
        const fresh = sentences.filter((s) => !shownSentences.has(s));
        const issueSentences = fresh.length > 0 ? fresh : sentences.slice(-1);
        for (const s of sentences) shownSentences.add(s);
        const issueText = issueSentences.join("");

        return (
          <li
            key={advice.id}
            className="relative overflow-hidden rounded-xl border border-gold/25 bg-white shadow-sm"
          >
            <span
              aria-hidden="true"
              className={`absolute inset-y-0 left-0 w-1.5 ${style.bar}`}
            />
            <div className="space-y-2.5 p-3 pl-4 sm:p-4 sm:pl-5">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-charcoal font-serif text-sm font-bold text-gold">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <PriorityBadge level={advice.priorityLevel} />
                  <h4 className="mt-1 text-base font-extrabold leading-snug text-charcoal sm:text-lg">
                    {advice.title ?? adviceTitle(advice.id)}
                  </h4>
                </div>
              </div>

              <AdviceBlock2
                icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                label="現在の問題点"
                labelClass={style.label}
                boxClass={`${style.soft} ${style.border}`}
              >
                <HighlightNumbers text={issueText} className={style.text} />
              </AdviceBlock2>

              <AdviceBlock2
                icon={<Wrench className="h-3.5 w-3.5" aria-hidden="true" />}
                label="具体的な改善方法"
                labelClass="text-gold-dark"
                boxClass="border-gold/30 bg-ivory/60"
              >
                {advice.action}
              </AdviceBlock2>

              <AdviceBlock2
                icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
                label="期待効果"
                labelClass="text-[#047a3b]"
                boxClass="border-[#047a3b]/25 bg-[#047a3b]/5"
              >
                <span className="font-semibold">{advice.expectedEffect}</span>
              </AdviceBlock2>

              <p className="border-t border-gold/15 pt-2 text-[11px] leading-relaxed text-muted">
                根拠：{advice.reason}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** 改善が必要なセクションごとの独立カード（プレミアム限定） */
function ImprovementNeededSections({ audit }: { audit: PremiumSectionAudit }) {
  const { items, counts } = audit;

  const groups = audit.sections.map((section) => {
    const sectionItems = items.filter((item) => item.sectionKey === section.key);
    const top = sectionItems.reduce<AdvicePriorityLevel>(
      (best, item) =>
        PRIORITY_RANK[item.priorityLevel] < PRIORITY_RANK[best]
          ? item.priorityLevel
          : best,
      "low",
    );
    return { ...section, items: sectionItems, top };
  })
    .filter((group) => group.items.length > 0)
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.top] - PRIORITY_RANK[b.top] ||
        b.items.length - a.items.length,
    );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h4 className="flex items-center gap-2 text-lg font-extrabold text-charcoal sm:text-xl">
          <ClipboardList
            className="h-5 w-5 text-gold-dark"
            aria-hidden="true"
          />
          求人情報の改善が必要な項目
        </h4>
        {counts.total > 0 && (
          <p className="text-sm font-bold text-charcoal">
            <span className="font-serif text-2xl font-extrabold text-red-600 sm:text-3xl">
              {counts.total}
            </span>
            件
          </p>
        )}
      </div>

      {counts.total === 0 ? (
        <p className="mt-2 rounded-lg border border-[#047a3b]/25 bg-[#047a3b]/5 p-3 text-sm font-semibold text-[#047a3b]">
          登録内容から指摘できる不足・不備は見つかりませんでした。
        </p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(["high", "medium", "low"] as const).map((level) => (
              <span
                key={level}
                className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${PRIORITY_STYLE[level].badge}`}
              >
                優先度{PRIORITY_LABEL[level]}　{counts[level]}件
              </span>
            ))}
          </div>

          <ul className="mt-3 space-y-3">
            {groups.map((group) => {
              const style = PRIORITY_STYLE[group.top];
              const sorted = [...group.items].sort(
                (a, b) =>
                  PRIORITY_RANK[a.priorityLevel] -
                  PRIORITY_RANK[b.priorityLevel],
              );
              return (
                <li
                  key={group.key}
                  className="relative overflow-hidden rounded-xl border border-gold/25 bg-white shadow-sm"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-0 left-0 w-1.5 ${style.bar}`}
                  />
                  <div className="p-3 pl-4 sm:p-4 sm:pl-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <PriorityBadge level={group.top} />
                        <h5 className="mt-1 text-lg font-extrabold leading-snug text-charcoal sm:text-xl">
                          {group.label}
                        </h5>
                      </div>
                      <p className="shrink-0 text-right">
                        <span
                          className={`font-serif text-3xl font-extrabold leading-none sm:text-4xl ${style.text}`}
                        >
                          {group.items.length}
                        </span>
                        <span className="ml-0.5 text-sm font-bold text-charcoal">
                          件
                        </span>
                        <span className="block text-[10px] font-medium text-muted">
                          不足・不備
                        </span>
                      </p>
                    </div>

                    <ul className="mt-3 divide-y divide-gold/15 border-t border-gold/15">
                      {sorted.map((item) => {
                        const itemStyle = PRIORITY_STYLE[item.priorityLevel];
                        const steps = item.improvement.split(" ／ ");
                        return (
                          <li key={item.id} className="py-3 last:pb-0">
                            <div className="flex items-start gap-2">
                              <span
                                aria-hidden="true"
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${itemStyle.bar}`}
                              />
                              <p className="text-sm font-semibold leading-relaxed text-charcoal">
                                <HighlightNumbers
                                  text={item.problem}
                                  className={itemStyle.text}
                                />
                              </p>
                            </div>
                            <div className="mt-2 rounded-lg border border-gold/30 bg-ivory/60 p-2.5">
                              <p className="flex items-center gap-1.5 text-xs font-bold text-gold-dark">
                                <Wrench
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                追加・修正すべき内容
                              </p>
                              {steps.length > 1 ? (
                                <ul className="mt-1 space-y-1">
                                  {steps.map((step) => (
                                    <li
                                      key={step}
                                      className="flex gap-1.5 text-sm leading-relaxed text-charcoal"
                                    >
                                      <span
                                        aria-hidden="true"
                                        className="text-gold-dark"
                                      >
                                        ▸
                                      </span>
                                      <span>{step}</span>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="mt-1 text-sm leading-relaxed text-charcoal">
                                  {item.improvement}
                                </p>
                              )}
                            </div>
                            <details className="mt-1.5 text-[11px] leading-relaxed text-muted">
                              <summary className="cursor-pointer select-none font-medium">
                                理由と期待効果
                              </summary>
                              <p className="mt-1">理由：{item.reason}</p>
                              <p>期待効果：{item.effect}</p>
                              {item.inTopAdvice && (
                                <p>
                                  ※「具体的な改善内容」でも優先課題として取り上げています。
                                </p>
                              )}
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function PremiumSubHeading({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <h4 className="flex items-center gap-2 text-base font-extrabold text-charcoal sm:text-lg">
      {icon}
      {children}
    </h4>
  );
}

/** プレミアム限定の詳細分析（表示順：改善項目 → 最大の課題 → 強み → 競合比較 → 確認指標 → 問題なし項目） */
function PremiumAnalysisView({
  premium,
}: {
  premium: NonNullable<ReportPayload["premium"]>;
}) {
  const audit = premium.sectionAudit;
  const okSections = audit.sections.filter((section) => section.itemCount === 0);
  const iconClass = "h-5 w-5 text-gold-dark";

  return (
    // 親セクションの左右・下の余白を打ち消し、画面幅いっぱいに表示する
    <div className="-mx-5 -mb-5 mt-1 overflow-hidden rounded-b-2xl border-y-4 border-gold bg-ivory/50 sm:-mx-6 sm:-mb-6">
      <header className="relative overflow-hidden bg-gradient-to-b from-black via-charcoal to-[#1f1a12] px-3 py-6 text-center sm:py-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold to-transparent"
        />
        <p className="text-[11px] font-bold uppercase tracking-[0.4em] text-gold sm:text-xs">
          Premium Analysis
        </p>
        <div
          aria-hidden="true"
          className="mx-auto mt-2 flex items-center justify-center gap-2 text-gold"
        >
          <span className="h-px w-10 bg-gradient-to-r from-transparent to-gold" />
          <Award className="h-5 w-5" />
          <span className="h-px w-10 bg-gradient-to-l from-transparent to-gold" />
        </div>
        <h3 className="mt-2 font-serif text-2xl font-extrabold leading-tight text-gold-light sm:text-3xl">
          プレミアム限定の詳細分析
        </h3>
        <p className="mt-2 text-[11px] font-medium text-gold/80 sm:text-xs">
          ここからはプレミアムプラン限定の分析です
        </p>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-gold to-transparent"
        />
      </header>

      <div className="space-y-5 px-2 py-4 sm:px-4 sm:py-5">
      {/* ① 求人情報の改善が必要な項目 */}
      <ImprovementNeededSections audit={audit} />

      {/* ② 最大の課題 */}
      {premium.mainChallenge && (
        <div className="rounded-xl bg-charcoal p-3.5 sm:p-4">
          <p className="flex items-center gap-1.5 text-xs font-bold text-gold">
            <Target className="h-4 w-4" aria-hidden="true" />
            最大の課題
          </p>
          <p className="mt-1.5 text-base font-bold leading-relaxed text-white">
            {premium.mainChallenge}
          </p>
        </div>
      )}

      {/* ③ 現在の強み */}
      <div>
        <PremiumSubHeading
          icon={<CheckCircle2 className="h-5 w-5 text-[#047a3b]" aria-hidden="true" />}
        >
          現在の強み
        </PremiumSubHeading>
        {premium.strengths?.length ? (
          <ul className="mt-2 space-y-1.5">
            {premium.strengths.map((item) => (
              <li
                key={item}
                className="flex gap-2 rounded-lg border border-[#047a3b]/20 bg-[#047a3b]/5 px-3 py-2 text-sm leading-relaxed text-charcoal"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#047a3b]"
                  aria-hidden="true"
                />
                <span>
                  <HighlightNumbers text={item} className="text-[#047a3b]" />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-sm text-muted">計測を蓄積中です。</p>
        )}
      </div>

      {/* ④ 競合平均との比較 */}
      <div>
        <PremiumSubHeading icon={<BarChart3 className={iconClass} aria-hidden="true" />}>
          競合平均との比較
        </PremiumSubHeading>
        {premium.peerGaps?.length ? (
          <ul className="mt-2 divide-y divide-gold/15 overflow-hidden rounded-lg border border-gold/25 bg-white">
            {premium.peerGaps.map((gap) => (
              <li
                key={gap}
                className="px-3 py-2 text-sm leading-relaxed text-charcoal"
              >
                <HighlightNumbers text={gap} className="text-charcoal" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-sm text-muted">
            同一エリア・同一業種の比較対象が足りないため、今回は省略しています。
          </p>
        )}
      </div>

      {/* ⑤ 次に確認すべき数値 */}
      <div>
        <PremiumSubHeading icon={<Eye className={iconClass} aria-hidden="true" />}>
          次に確認すべき数値
        </PremiumSubHeading>
        <ul className="mt-2 flex flex-wrap gap-2">
          {(premium.nextMetricsToWatch ?? []).map((metric) => (
            <li
              key={metric}
              className="rounded-lg border border-gold/40 bg-white px-3 py-1.5 text-sm font-bold text-charcoal"
            >
              {metric}
            </li>
          ))}
        </ul>
      </div>

      {/* ⑥ 問題のない求人情報項目 */}
      <div className="border-t border-gold/20 pt-3">
        <p className="text-xs font-bold text-muted">問題のない求人情報項目</p>
        {okSections.length === 0 ? (
          <p className="mt-1 text-xs text-muted">
            すべてのセクションに改善点があります。
          </p>
        ) : (
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
            {okSections.map((section) => (
              <li
                key={section.key}
                className="flex items-center gap-1 text-xs text-muted"
              >
                <CheckCircle2
                  className="h-3.5 w-3.5 text-[#047a3b]/70"
                  aria-hidden="true"
                />
                {section.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      </div>
    </div>
  );
}

export function ShopImprovementReport({
  monthlyApplications,
  monthlyApplicationsLoading,
  lightPlan,
  jobPlan,
  jobId,
}: ShopImprovementReportProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [light, setLight] = useState<ShopLightAnalyticsSummary | null>(null);
  /** サーバーから最新の結果を受け取ったか（保存済みの結果で上書きしないため） */
  const receivedFreshRef = useRef(false);
  /** 画面に何か表示済みか（取得失敗時に表示を消さないため） */
  const hasContentRef = useRef(false);

  // 最新の結果をサーバーから取得する。取得は1本にまとめ、
  // 更新中（stale）の場合は少し待って再取得し、最新の分析結果に入れ替える。
  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;

    const load = async (force: boolean) => {
      try {
        const response = await fetchImprovementReport({ force });
        if (cancelled) return;

        if (!response.ok || (!response.report && !response.light)) {
          // 401/403 はプラン案内など店舗向け文言をそのまま表示。
          // それ以外（DBエラー等）は固定メッセージにし、英語の詳細は出さない。
          const authError = response.status === 401 || response.status === 403;
          if (authError || !hasContentRef.current) {
            setError(
              authError
                ? (response.message ?? REPORT_LOAD_ERROR_MESSAGE)
                : REPORT_LOAD_ERROR_MESSAGE,
            );
            setReport(null);
            setLight(null);
            hasContentRef.current = false;
          }
          return;
        }
        receivedFreshRef.current = true;
        hasContentRef.current = true;
        setReport(response.report ?? null);
        setLight(response.report ? null : (response.light ?? null));
        setError("");
        writeCachedImprovementReport({
          report: response.report,
          light: response.light,
        });

        if (response.stale && retries < 3) {
          retries += 1;
          retryTimer = setTimeout(() => void load(true), 3000);
        }
      } catch (err) {
        if (cancelled) return;
        console.error("[ShopImprovementReport] fetch failed", err);
        if (!hasContentRef.current) {
          setReport(null);
          setLight(null);
          setError(REPORT_LOAD_ERROR_MESSAGE);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load(false);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  // 前回の結果が保存されていれば、取得完了を待たずに先に表示する（再訪問時の即時表示）。
  // 別プラン・別月の結果は使わないため、プラン対象外の内容は表示されない。
  useEffect(() => {
    if (!jobId || receivedFreshRef.current || hasContentRef.current) return;
    const cached = readCachedImprovementReport(jobId, jobPlan);
    if (!cached) return;
    hasContentRef.current = true;
    setReport(cached.report ?? null);
    setLight(cached.report ? null : (cached.light ?? null));
    setError("");
    setLoading(false);
  }, [jobId, jobPlan]);

  const premium = report?.premium ?? null;
  const isLightPlan = jobPlan === "light";
  // サーバーのプラン判定（レスポンス種別）を優先し、読み込み中は props で見出しを出し分ける。
  const isLightView = light != null || (lightPlan && !report);

  // 月間応募数はダッシュボード側で取得済みのデータを使うため、レポート取得失敗時も表示できる。
  const monthlyApplicationsBlock = (
    <div>
      <h3 className="text-sm font-semibold text-charcoal">月間応募数</h3>
      <p className="mt-1 text-xs text-muted">月次の応募推移です。</p>
      <div className="mt-2">
        {monthlyApplicationsLoading ? (
          <div className="h-48 animate-pulse rounded-2xl border border-gold/15 bg-ivory/60" />
        ) : (
          <MonthlyApplicationChart data={monthlyApplications} />
        )}
      </div>
    </div>
  );

  return (
    <section className="mb-8 rounded-2xl border border-gold/25 bg-white p-5 shadow-gold sm:p-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            {isLightView
              ? isLightPlan
                ? "応募分析"
                : "アクセス・応募分析"
              : "アクセス・応募分析・レポート"}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {isLightView
              ? isLightPlan
                ? `${light?.monthLabel ?? "今月"}の応募の状況です。`
                : `${light?.monthLabel ?? "今月"}のアクセスと応募の状況です。`
              : report
                ? `${report.monthLabel}の数値と求人内容から、応募を増やすための改善案をご提案します。`
                : "今月の数値と求人内容から、応募を増やすための改善案をご提案します。"}
          </p>
        </div>
        {premium && (
          <span className="self-start rounded-full bg-charcoal px-3 py-1 text-[11px] font-medium text-white sm:self-auto">
            プレミアム詳細分析
          </span>
        )}
      </div>

      <div className="mt-4">
        {loading && <ReportSkeleton />}

        {!loading && error && (
          <div className="space-y-5">
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
            {monthlyApplicationsBlock}
          </div>
        )}

        {!loading && light && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-charcoal">
                {isLightPlan ? "基本的な応募状況" : "基本的なアクセス・応募状況"}
              </h3>
              <p className="mt-1 text-xs text-muted">
                対象期間：{light.periodLabel || light.monthLabel}
              </p>
              <div
                className={`mt-2 grid grid-cols-2 gap-2 ${
                  isLightPlan ? "lg:grid-cols-3" : "lg:grid-cols-4"
                }`}
              >
                {!isLightPlan && (
                  <MetricCard label="表示回数" value={light.current.impressions} />
                )}
                <MetricCard
                  label="LINE応募数"
                  value={light.current.lineClicks}
                />
                <MetricCard
                  label="電話応募数"
                  value={light.current.phoneClicks}
                />
                <MetricCard
                  label="応募数"
                  value={light.current.applyTotal}
                />
              </div>
            </div>

            {!isLightPlan && (
              <ShopMonthlyImpressionBarChart data={light.monthly ?? []} />
            )}

            {monthlyApplicationsBlock}

            <p className="text-[11px] leading-relaxed text-muted">
              {isLightPlan
                ? "応募数は実際の応募完了人数ではなく、LINE・電話の応募ボタンのクリック数です。詳細クリック数や改善レポートはスタンダード以上のプランでご利用いただけます。"
                : "応募数は実際の応募完了人数ではなく、LINE・電話の応募ボタンのクリック数です。表示回数は同一ユーザーの1分以内の連続表示と、管理画面・プレビューからのアクセスを除外しています。詳細クリック数や改善レポートはスタンダード以上のプランでご利用いただけます。"}
            </p>
          </div>
        )}

        {!loading && report && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-charcoal">
                {report.monthLabel}の状況
              </h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <MetricCard label="表示回数" value={report.current.impressions} />
                <MetricCard
                  label="店舗詳細クリック"
                  value={report.current.detailClicks}
                />
                <MetricCard
                  label="LINE応募数"
                  value={report.current.lineClicks}
                />
                <MetricCard
                  label="電話応募数"
                  value={report.current.phoneClicks}
                />
                <MetricCard
                  label="応募数"
                  value={report.current.applyTotal}
                />
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-charcoal">応募率</h3>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <RateCard
                  label="詳細クリック率"
                  value={report.rates.detailClickRate}
                  description="店舗詳細クリック数 ÷ 表示回数"
                />
                <RateCard
                  label="応募率"
                  value={report.rates.applyClickRate}
                  description="応募数 ÷ 店舗詳細クリック数"
                />
              </div>
            </div>

            <ShopMonthlyImpressionBarChart data={report.monthly ?? []} />

            {monthlyApplicationsBlock}

            <div>
              <h3 className="text-sm font-semibold text-charcoal">
                {report.previousMonthLabel}との比較
              </h3>
              <ul className="mt-2 divide-y divide-gold/15 overflow-hidden rounded-xl border border-gold/20">
                {report.comparison.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 bg-white px-3 py-2.5 text-sm"
                  >
                    <span className="text-charcoal">{item.label}</span>
                    <span className="flex items-baseline gap-2 text-right">
                      <span className="text-xs text-muted">
                        {item.unit === "percent"
                          ? `${item.previous}% → ${item.current}%`
                          : `${formatCount(item.previous)} → ${formatCount(item.current)}`}
                      </span>
                      <span
                        className={`font-medium ${diffToneClass(item.diff)}`}
                      >
                        {item.unit === "percent"
                          ? formatSignedPoint(item.diff)
                          : formatSignedCount(item.diff)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-charcoal">現在の状況</h3>
              <ul className="mt-2 space-y-1.5 rounded-xl border border-gold/20 bg-ivory/40 p-4">
                {(report.situationSummary ?? []).map((line) => (
                  <li
                    key={line}
                    className="flex gap-2 text-sm leading-relaxed text-charcoal"
                  >
                    <span aria-hidden="true" className="text-gold-dark">
                      ・
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              {report.peerComparison && (
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  同業比較は同一エリア・同一業種の公開求人
                  {report.peerComparison.sampleSize}件
                  {report.peerComparison.isReference
                    ? "に基づく参考値です。件数が少ないため断定には使いません。"
                    : "の平均値です。"}
                </p>
              )}
            </div>

            <AdviceBlock
              title="良い点"
              tone="good"
              items={report.goodPoints}
              emptyText="来月に向けて数値を蓄積中です。"
            />

            <div className="rounded-xl border border-gold/20 bg-ivory/40 p-4">
              <h3 className="text-sm font-semibold text-charcoal">改善優先度</h3>
              {(() => {
                const groups = groupAdvicesByPriority(report.advices ?? []);
                const levels: AdvicePriorityLevel[] = ["high", "medium", "low"];
                const hasAny = levels.some((level) => groups[level].length > 0);
                if (!hasAny) {
                  return (
                    <p className="mt-2 text-sm text-muted">
                      {report.current.applyTotal === 0
                        ? "応募率が0%のため、応募につながる求人内容・口コミ・待遇・応募導線の改善を優先してください。"
                        : "優先して直す項目はありません（現状維持）。"}
                    </p>
                  );
                }
                return (
                  <div className="mt-3 space-y-3">
                    {levels.map((level) =>
                      groups[level].length === 0 ? null : (
                        <div key={level}>
                          <p className="text-xs font-medium text-muted">
                            {PRIORITY_LABEL[level]}
                          </p>
                          <ul className="mt-1 space-y-1">
                            {groups[level].map((advice) => (
                              <li
                                key={advice.id}
                                className="text-sm leading-relaxed text-charcoal"
                              >
                                ・{advice.issue}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ),
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-charcoal">
                具体的な改善内容
              </h3>
              <p className="mt-1 text-xs text-muted">
                影響が大きい順に最大3件まで表示します。
              </p>
              <ConcreteAdviceList
                advices={report.advices ?? []}
                applyTotal={report.current.applyTotal}
              />
            </div>

            <div className="rounded-xl border border-[#047a3b]/20 bg-[#047a3b]/5 p-4">
              <h3 className="text-sm font-semibold text-charcoal">
                改善後に期待できること
              </h3>
              {(report.advices ?? []).length === 0 ? (
                <p className="mt-2 text-sm text-muted">
                  {report.current.applyTotal === 0
                    ? "応募率の改善・応募数の増加が期待できます。"
                    : "現状維持により、既存の閲覧率・応募率を保てます。"}
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {[
                    ...new Set(
                      (report.advices ?? []).map((a) => a.expectedEffect),
                    ),
                  ].map((effect) => (
                    <li
                      key={effect}
                      className="flex gap-2 text-sm leading-relaxed text-charcoal"
                    >
                      <span aria-hidden="true" className="text-gold-dark">
                        ・
                      </span>
                      <span>{effect}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {premium && <PremiumAnalysisView premium={premium} />}
          </div>
        )}
      </div>
    </section>
  );
}
