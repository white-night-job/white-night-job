"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ImageUploadSizeHint } from "@/components/ImageUploadSizeHint";
import { HourlyPayInput } from "@/components/HourlyPayInput";
import {
  HOURLY_PAY_SUFFIX_FROM,
  HOURLY_PAY_SUFFIX_PLAIN,
} from "@/lib/hourly-pay-input";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BENEFIT_CATEGORIES,
  getKnownBenefits,
  getUncategorizedBenefits,
} from "@/data/benefits";
import { useScrollToTopAfterChange } from "@/hooks/useScrollToTopAfterChange";
import { useAuthSessionGuard } from "@/hooks/useAuthSessionGuard";
import {
  buildShopLoginRedirectUrl,
  checkShopSession,
  readJsonWithAuth,
  SESSION_EXPIRED_MESSAGE,
  SessionExpiredError,
  isSessionExpiredError,
} from "@/lib/auth-session-client";
import {
  clearShopJobFormDraft,
  loadShopJobFormDraft,
  saveShopJobFormDraft,
} from "@/lib/job-form-draft-storage";
import {
  aggregateMonthlyApplicationsForJob,
  emptyApplicationDetail,
  type ApplicationRow,
  type JobApplicationDetail,
} from "@/lib/job-applications";
import {
  getDisplayStoreImages,
  parseBenefits,
  sanitizeJobFaqsForSave,
  sanitizeStoreImagesForSave,
} from "@/lib/job-db";
import { buildPreviewJobFromShopForm } from "@/lib/job-preview";
import { toOpenDateInputValue } from "@/lib/job-listing";
import { JOBS_UPDATED_EVENT } from "@/lib/job-storage";
import {
  promoteTempImagesInPayload,
  uploadTempImage,
} from "@/lib/upload-temp-client";
import {
  FIXED_AREA,
  JOB_FAQ_MAX,
  type District,
  type Job,
  type JobFaqEntry,
  type JobType,
} from "@/types/job";
import { formatDistrictLabel } from "@/data/districts";
import {
  clearCachedImprovementReports,
  fetchImprovementReport,
} from "@/lib/improvement-report-client";
import { ShopGirlReviewsManager } from "@/components/ShopGirlReviewsManager";
import { ShopLineNotifyStatus } from "@/components/ShopLineNotifyStatus";
import {
  getPlanDefinition,
  getPlanFeatures,
  parseJobPlan,
  type JobPlan,
} from "@/lib/job-plan";

// 集計・取得処理は維持したまま、将来すぐ再表示できるよう表示だけを制御する。
const SHOW_NOTIFICATION_AUDIENCE = false;

const ShopImprovementReport = dynamic(
  () =>
    import("@/components/ShopImprovementReport").then(
      (mod) => mod.ShopImprovementReport,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="mb-8 h-64 animate-pulse rounded-2xl border border-gold/20 bg-white" />
    ),
  },
);

const JobListingPreview = dynamic(
  () =>
    import("@/components/JobListingPreview").then((mod) => mod.JobListingPreview),
  { ssr: false },
);

type TrialVisitChoice = "" | "yes" | "no";

type ShopForm = {
  shopName: string;
  district: District;
  jobType: JobType;
  imageUrl: string;
  salary: string;
  access: string;
  businessHours: string;
  workHours: string;
  openDate: string;
  ageGroup: string;
  customerPersonalityLevel: number;
  customerAgeLevel: number;
  customerRegularLevel: number;
  introductionText: string;
  descriptionText: string;
  recruiterName: string;
  recruiterTitle: string;
  recruiterImage: string;
  recruiterMessage: string;
  managerComment: string;
  storeImages: string[];
  benefits: string[];
  otherBenefits: string;
  requirements: string;
  regularHourlyPay: string;
  trialHourlyPay: string;
  backPayDetails: string;
  salaryPaymentMethod: string;
  minWorkDays: string;
  costumeUniform: string;
  trialVisitAvailable: TrialVisitChoice;
  trialVisitNotes: string;
  employmentType: string;
  transportationAllowance: string;
  workDays: string;
  holidays: string;
  jobDuties: string;
  faqs: JobFaqEntry[];
  phone: string;
  xUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
  youtubeUrl: string;
  websiteUrl: string;
  lineUrl: string;
};

function trialVisitToChoice(
  value: boolean | undefined,
): TrialVisitChoice {
  if (value === true) return "yes";
  if (value === false) return "no";
  return "";
}

function trialVisitFromChoice(
  value: TrialVisitChoice,
): boolean | null {
  if (value === "yes") return true;
  if (value === "no") return false;
  return null;
}

const SHOP_FORM_DEFAULTS: Pick<
  ShopForm,
  | "workHours"
  | "requirements"
  | "regularHourlyPay"
  | "trialHourlyPay"
  | "backPayDetails"
  | "salaryPaymentMethod"
  | "minWorkDays"
  | "costumeUniform"
  | "trialVisitAvailable"
  | "trialVisitNotes"
  | "employmentType"
  | "transportationAllowance"
  | "workDays"
  | "holidays"
  | "jobDuties"
  | "faqs"
> = {
  workHours: "",
  requirements: "",
  regularHourlyPay: "",
  trialHourlyPay: "",
  backPayDetails: "",
  salaryPaymentMethod: "",
  minWorkDays: "",
  costumeUniform: "",
  trialVisitAvailable: "",
  trialVisitNotes: "",
  employmentType: "",
  transportationAllowance: "",
  workDays: "",
  holidays: "",
  jobDuties: "",
  faqs: [],
};

const FAQ_QUESTION_EXAMPLES = [
  "未経験でも応募できますか？",
  "体験入店はできますか？",
  "お酒が飲めなくても大丈夫ですか？",
  "ノルマや罰金はありますか？",
  "ドレス・衣装は用意されていますか？",
  "日払いはできますか？",
  "送迎はありますか？",
  "友達と一緒に応募できますか？",
] as const;

function emptyFaqEntry(): JobFaqEntry {
  return { question: "", answer: "" };
}

function normalizeFaqsForForm(value: unknown): JobFaqEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, JOB_FAQ_MAX)
    .map((item) => {
      if (!item || typeof item !== "object") return emptyFaqEntry();
      const record = item as Record<string, unknown>;
      return {
        question: String(record.question ?? ""),
        answer: String(record.answer ?? ""),
      };
    });
}

function normalizeShopForm(raw: Partial<ShopForm>): ShopForm {
  const base = raw as ShopForm;
  return {
    ...base,
    ...SHOP_FORM_DEFAULTS,
    workHours: raw.workHours ?? "",
    requirements: raw.requirements ?? "",
    regularHourlyPay: raw.regularHourlyPay ?? "",
    trialHourlyPay: raw.trialHourlyPay ?? "",
    backPayDetails: raw.backPayDetails ?? "",
    salaryPaymentMethod: raw.salaryPaymentMethod ?? "",
    minWorkDays: raw.minWorkDays ?? "",
    costumeUniform: raw.costumeUniform ?? "",
    trialVisitAvailable: raw.trialVisitAvailable ?? "",
    trialVisitNotes: raw.trialVisitNotes ?? "",
    employmentType: raw.employmentType ?? "",
    transportationAllowance: raw.transportationAllowance ?? "",
    workDays: raw.workDays ?? "",
    holidays: raw.holidays ?? "",
    jobDuties: raw.jobDuties ?? "",
    faqs: normalizeFaqsForForm(raw.faqs),
  };
}

const inputClass =
  "w-full rounded-xl border border-gold/30 bg-ivory px-4 py-3 text-base outline-none focus:border-gold focus:ring-2 focus:ring-gold/20";

const readonlyInputClass = `${inputClass} cursor-not-allowed bg-zinc-100 text-charcoal`;

const labelClass = "mb-1.5 block text-sm font-medium text-charcoal";

function normalizeAtmosphereLevel(value: number | undefined | null): number {
  if (!value || Number.isNaN(value)) return 3;
  return Math.min(5, Math.max(1, Math.round(value)));
}

type AtmosphereSliderKey =
  | "customerPersonalityLevel"
  | "customerAgeLevel"
  | "customerRegularLevel";

const ATMOSPHERE_SLIDERS: Array<{
  key: AtmosphereSliderKey;
  label: string;
  leftLabel: string;
  rightLabel: string;
}> = [
  {
    key: "customerPersonalityLevel",
    label: "お店の雰囲気",
    leftLabel: "にぎやか",
    rightLabel: "落ち着いている",
  },
  {
    key: "customerAgeLevel",
    label: "お客様の年齢層",
    leftLabel: "若い",
    rightLabel: "年配",
  },
  {
    key: "customerRegularLevel",
    label: "来店傾向",
    leftLabel: "新規",
    rightLabel: "常連",
  },
];

function toForm(job: Job): ShopForm {
  return {
    shopName: job.shopName,
    district: job.district,
    jobType: job.jobType,
    imageUrl: job.imageUrl ?? "",
    salary: job.salary,
    access: job.access ?? "",
    businessHours: job.businessHours ?? "",
    workHours: job.workHours ?? "",
    openDate: toOpenDateInputValue(job.openDate),
    ageGroup: job.ageGroup ?? "",
    customerPersonalityLevel: normalizeAtmosphereLevel(
      job.customerPersonalityLevel,
    ),
    customerAgeLevel: normalizeAtmosphereLevel(job.customerAgeLevel),
    customerRegularLevel: normalizeAtmosphereLevel(job.customerRegularLevel),
    introductionText: job.introductionText ?? "",
    descriptionText: job.descriptionText ?? "",
    recruiterName: job.recruiterName ?? "",
    recruiterTitle: job.recruiterTitle ?? "",
    recruiterImage: job.recruiterImage ?? "",
    recruiterMessage: job.recruiterMessage ?? "",
    managerComment: job.managerComment ?? "",
    storeImages: getDisplayStoreImages(job),
    benefits: getKnownBenefits(job.benefits),
    otherBenefits: [
      ...(job.otherBenefits ?? []),
      ...getUncategorizedBenefits(job.benefits),
    ].join("\n"),
    requirements: (job.requirements ?? []).join("\n"),
    regularHourlyPay: job.regularHourlyPay ?? "",
    trialHourlyPay: job.trialHourlyPay ?? "",
    backPayDetails: job.backPayDetails ?? "",
    salaryPaymentMethod: job.salaryPaymentMethod ?? "",
    minWorkDays: job.minWorkDays ?? "",
    costumeUniform: job.costumeUniform ?? "",
    trialVisitAvailable: trialVisitToChoice(job.trialVisitAvailable),
    trialVisitNotes: job.trialVisitNotes ?? "",
    employmentType: job.employmentType ?? "",
    transportationAllowance: job.transportationAllowance ?? "",
    workDays: job.workDays ?? "",
    holidays: job.holidays ?? "",
    jobDuties: job.jobDuties ?? "",
    faqs: normalizeFaqsForForm(job.faqs),
    phone: job.phone ?? "",
    xUrl: job.xUrl ?? "",
    instagramUrl: job.instagramUrl ?? "",
    tiktokUrl: job.tiktokUrl ?? "",
    youtubeUrl: job.youtubeUrl ?? "",
    websiteUrl: job.websiteUrl ?? "",
    lineUrl: job.lineUrl,
  };
}

function toPayload(form: ShopForm) {
  return {
    imageUrl: form.imageUrl,
    salary: form.salary,
    access: form.access || undefined,
    businessHours: form.businessHours || undefined,
    workHours: form.workHours,
    ageGroup: form.ageGroup || undefined,
    customerPersonalityLevel: form.customerPersonalityLevel,
    customerAgeLevel: form.customerAgeLevel,
    customerRegularLevel: form.customerRegularLevel,
    introductionText: form.introductionText || undefined,
    descriptionText: form.descriptionText || undefined,
    recruiterName: form.recruiterName || undefined,
    recruiterTitle: form.recruiterTitle || undefined,
    recruiterImage: form.recruiterImage,
    recruiterMessage: form.recruiterMessage || undefined,
    managerComment: form.managerComment || undefined,
    storeImages: sanitizeStoreImagesForSave(form.storeImages),
    benefits: form.benefits,
    otherBenefits: parseBenefits(form.otherBenefits),
    requirements: parseBenefits(form.requirements),
    regularHourlyPay: form.regularHourlyPay,
    trialHourlyPay: form.trialHourlyPay,
    backPayDetails: form.backPayDetails,
    salaryPaymentMethod: form.salaryPaymentMethod,
    minWorkDays: form.minWorkDays,
    costumeUniform: form.costumeUniform,
    trialVisitAvailable: trialVisitFromChoice(form.trialVisitAvailable),
    trialVisitNotes: form.trialVisitNotes,
    employmentType: form.employmentType,
    transportationAllowance: form.transportationAllowance,
    workDays: form.workDays,
    holidays: form.holidays,
    jobDuties: form.jobDuties,
    faqs: sanitizeJobFaqsForSave(form.faqs),
    phone: form.phone || undefined,
    xUrl: form.xUrl || undefined,
    instagramUrl: form.instagramUrl || undefined,
    tiktokUrl: form.tiktokUrl || undefined,
    youtubeUrl: form.youtubeUrl || undefined,
    websiteUrl: form.websiteUrl || undefined,
    lineUrl: form.lineUrl,
  };
}

async function readJson<T>(response: Response): Promise<T> {
  return readJsonWithAuth<T>(response);
}

export default function ShopDashboardPage() {
  const router = useRouter();
  const topImageInputRef = useRef<HTMLInputElement>(null);
  const recruiterImageInputRef = useRef<HTMLInputElement>(null);
  const storeImageInputRef = useRef<HTMLInputElement>(null);
  const [authVerified, setAuthVerified] = useState(false);
  const [adminView, setAdminView] = useState(false);
  const [shellShopName, setShellShopName] = useState("");
  const [shellPublished, setShellPublished] = useState<boolean | null>(null);
  const [shellDistrict, setShellDistrict] = useState("");
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [jobLoading, setJobLoading] = useState(true);
  const [deferredLoading, setDeferredLoading] = useState(true);
  const shellTimedRef = useRef(false);
  const [form, setForm] = useState<ShopForm | null>(null);
  const [publishedJob, setPublishedJob] = useState<Job | null>(null);
  const [applicationRows, setApplicationRows] = useState<ApplicationRow[]>([]);
  const [applicationDetail, setApplicationDetail] =
    useState<JobApplicationDetail | null>(null);
  const [viewCount, setViewCount] = useState(0);
  const [message, setMessage] = useState("");
  const [boostMessage, setBoostMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [boostLoading, setBoostLoading] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  /** Header「プレビュー」: view-only listing preview (separate from edit-confirm preview). */
  const [showViewPreview, setShowViewPreview] = useState(false);
  const publishLockRef = useRef(false);
  const requestScrollToTop = useScrollToTopAfterChange([
    showPreview,
    showViewPreview,
  ]);
  const [uploadingTopImage, setUploadingTopImage] = useState(false);
  const [uploadingRecruiterImage, setUploadingRecruiterImage] = useState(false);
  const [uploadingStoreImages, setUploadingStoreImages] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [districtRank, setDistrictRank] = useState<number | null>(null);
  const [districtTotal, setDistrictTotal] = useState(0);
  const [sapporoRank, setSapporoRank] = useState<number | null>(null);
  const [sapporoTotal, setSapporoTotal] = useState(0);
  const [boostRemaining, setBoostRemaining] = useState(5);
  const [boostLimit, setBoostLimit] = useState(5);
  const [newJobNotifyCount, setNewJobNotifyCount] = useState(0);
  const [pickupNotifyCount, setPickupNotifyCount] = useState(0);
  const [jobPlan, setJobPlan] = useState<JobPlan>("light");
  const sessionRedirectRef = useRef(false);

  const handleSessionExpired = useCallback(
    (options?: { formToSave?: ShopForm | null; openForm?: boolean; preview?: boolean }) => {
      if (sessionRedirectRef.current) return;
      sessionRedirectRef.current = true;

      if (adminView) {
        try {
          sessionStorage.removeItem("wnj-shop-bootstrap");
        } catch {
          // ignore
        }
        setAuthVerified(false);
        window.location.href = "/admin/jobs";
        return;
      }

      const draftForm = options?.formToSave ?? form;
      if (draftForm) {
        saveShopJobFormDraft({
          form: draftForm as unknown as Record<string, unknown>,
          isFormOpen: options?.openForm ?? isFormOpen ?? showPreview,
          showPreview: options?.preview ?? showPreview,
          savedAt: Date.now(),
        });
      }

      try {
        sessionStorage.removeItem("wnj-shop-bootstrap");
      } catch {
        // ignore
      }

      setAuthVerified(false);
      setMessage(SESSION_EXPIRED_MESSAGE);
      router.replace(buildShopLoginRedirectUrl("/shop-dashboard"));
    },
    [adminView, form, isFormOpen, router, showPreview],
  );

  const ensureShopSession = useCallback(async (): Promise<boolean> => {
    const ok = await checkShopSession();
    if (!ok) {
      handleSessionExpired();
      return false;
    }
    return true;
  }, [handleSessionExpired]);

  useAuthSessionGuard({
    enabled: authVerified && (isFormOpen || showPreview || showViewPreview),
    checkSession: checkShopSession,
    onSessionExpired: () => handleSessionExpired(),
  });

  function markShellReady() {
    if (shellTimedRef.current) return;
    shellTimedRef.current = true;
    console.timeEnd("shop-dashboard:auth-to-shell");
  }

  async function loadShell() {
    console.time("shop-dashboard:shell-fetch");
    const data = await readJson<{
      jobId: string;
      shopName: string;
      published: boolean;
      plan: string | null;
      district: string;
      adminView?: boolean;
      timings?: Record<string, number>;
    }>(
      await fetch("/api/shop-dashboard", {
        cache: "no-store",
        credentials: "include",
      }),
    );
    console.timeEnd("shop-dashboard:shell-fetch");
    if (data.timings) {
      console.info("[shop-dashboard] shell timings", data.timings);
    }
    setJobId(data.jobId);
    setShellShopName(data.shopName);
    setShellPublished(data.published);
    setShellDistrict(data.district);
    setJobPlan(parseJobPlan(data.plan));
    setAdminView(Boolean(data.adminView));
    markShellReady();
  }

  async function loadMetrics() {
    setMetricsLoading(true);
    console.time("shop-dashboard:metrics-fetch");
    try {
      const data = await readJson<{
        applicationDetail: JobApplicationDetail;
        viewCount: number;
        sapporoRank: number | null;
        sapporoTotal: number;
        districtRank: number | null;
        districtTotal: number;
        boostRemaining: number;
        boostLimit: number;
        district?: string;
        timings?: Record<string, number>;
      }>(
        await fetch("/api/shop-dashboard/metrics", {
          cache: "no-store",
          credentials: "include",
        }),
      );
      console.timeEnd("shop-dashboard:metrics-fetch");
      if (data.timings) {
        console.info("[shop-dashboard] metrics timings", data.timings);
      }
      setApplicationDetail(data.applicationDetail);
      setViewCount(data.viewCount);
      setSapporoRank(
        typeof data.sapporoRank === "number" ? data.sapporoRank : null,
      );
      setSapporoTotal(data.sapporoTotal ?? 0);
      setDistrictRank(
        typeof data.districtRank === "number" ? data.districtRank : null,
      );
      setDistrictTotal(data.districtTotal ?? 0);
      setBoostRemaining(data.boostRemaining ?? 5);
      setBoostLimit(data.boostLimit ?? 5);
      if (data.district) setShellDistrict(data.district);
    } catch (error) {
      console.timeEnd("shop-dashboard:metrics-fetch");
      console.error("[shop-dashboard] metrics failed", error);
      setApplicationDetail(emptyApplicationDetail());
    } finally {
      setMetricsLoading(false);
    }
  }

  async function loadJobDetails() {
    setJobLoading(true);
    console.time("shop-dashboard:job-fetch");
    try {
      const data = await readJson<{ job: Job; timings?: Record<string, number> }>(
        await fetch("/api/shop-dashboard/job", {
          cache: "no-store",
          credentials: "include",
        }),
      );
      console.timeEnd("shop-dashboard:job-fetch");
      if (data.timings) {
        console.info("[shop-dashboard] job timings", data.timings);
      }
      setForm(toForm(data.job));
      setPublishedJob(data.job);
      setJobId(data.job.id);
      setShellShopName(data.job.shopName);
      setShellDistrict(data.job.district);
      setJobPlan(parseJobPlan(data.job.plan));
    } catch (error) {
      console.timeEnd("shop-dashboard:job-fetch");
      throw error;
    } finally {
      setJobLoading(false);
    }
  }

  async function loadDeferredDashboard() {
    setDeferredLoading(true);
    console.time("shop-dashboard:deferred-fetch");
    try {
      const data = await readJson<{
        applicationRows: ApplicationRow[];
        newJobNotifyCount?: number;
        pickupNotifyCount?: number;
        timings?: Record<string, number>;
      }>(
        await fetch("/api/shop-dashboard/deferred", {
          cache: "no-store",
          credentials: "include",
        }),
      );
      console.timeEnd("shop-dashboard:deferred-fetch");
      if (data.timings) {
        console.info("[shop-dashboard] deferred timings", data.timings);
      }
      setApplicationRows(data.applicationRows ?? []);
      setNewJobNotifyCount(data.newJobNotifyCount ?? 0);
      setPickupNotifyCount(data.pickupNotifyCount ?? 0);
    } catch (error) {
      console.timeEnd("shop-dashboard:deferred-fetch");
      console.error("[shop-dashboard] deferred load failed", error);
    } finally {
      setDeferredLoading(false);
    }
  }

  async function refreshAfterSave() {
    await Promise.all([loadJobDetails(), loadMetrics(), loadDeferredDashboard()]);
  }

  useEffect(() => {
    let cancelled = false;
    console.time("shop-dashboard:auth-to-shell");

    try {
      const raw = sessionStorage.getItem("wnj-shop-bootstrap");
      if (raw) {
        const bootstrap = JSON.parse(raw) as {
          shopName?: string;
          jobId?: string;
          plan?: string;
          published?: boolean;
        };
        if (bootstrap.shopName) {
          setShellShopName(bootstrap.shopName);
        }
        if (bootstrap.jobId) setJobId(bootstrap.jobId);
        if (bootstrap.plan) setJobPlan(parseJobPlan(bootstrap.plan));
        if (typeof bootstrap.published === "boolean") {
          setShellPublished(bootstrap.published);
        }
      }
    } catch {
      // ignore
    }

    void (async () => {
      // 認証確認（shell）を待たずに、独立したデータ取得を同時に開始する。
      // 各APIが自分で認証を確認するため、セキュリティ上の変化はない。
      // 未ログインの場合は shell の失敗でログイン画面へ移動する。
      void fetchImprovementReport().catch(() => undefined);
      // 分析セクションのコードも先に読み込んでおく（表示時の待ちを減らす）
      void import("@/components/ShopImprovementReport").catch(() => undefined);
      const dataLoads = Promise.all([
        loadMetrics(),
        loadJobDetails().catch((error) => {
          console.error("[shop-dashboard] job details failed", error);
        }),
        loadDeferredDashboard(),
      ]);

      try {
        await loadShell();
        if (cancelled) return;
        setAuthVerified(true);

        const shouldRestoreDraft =
          new URLSearchParams(window.location.search).get("restoreDraft") === "1";
        const pendingDraft = shouldRestoreDraft ? loadShopJobFormDraft() : null;

        await dataLoads;

        if (cancelled) return;

        if (pendingDraft?.form) {
          setForm(normalizeShopForm(pendingDraft.form as Partial<ShopForm>));
          if (pendingDraft.isFormOpen) setIsFormOpen(true);
          if (pendingDraft.showPreview) setShowPreview(true);
          setMessage(
            "入力内容を復元しました。内容をご確認のうえ、再度保存してください。",
          );
          clearShopJobFormDraft();
          router.replace("/shop-dashboard", { scroll: false });
        }
      } catch (error) {
        if (!cancelled) {
          if (isSessionExpiredError(error)) {
            handleSessionExpired();
          } else {
            router.replace(buildShopLoginRedirectUrl("/shop-dashboard"));
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-once bootstrap
  }, [router]);

  const monthlyApplicationStats = useMemo(
    () =>
      jobId ? aggregateMonthlyApplicationsForJob(applicationRows, jobId) : [],
    [applicationRows, jobId],
  );

  const planDefinition = getPlanDefinition(jobPlan);
  const planFeatures = getPlanFeatures(jobPlan);
  const analyticsEnabled = planFeatures.analytics;
  const isLightPlan = jobPlan === "light";

  function setField<K extends keyof ShopForm>(key: K, value: ShopForm[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  function toggleBenefit(benefit: string) {
    setForm((current) => {
      if (!current) return current;
      return {
        ...current,
        benefits: current.benefits.includes(benefit)
          ? current.benefits.filter((item) => item !== benefit)
          : [...current.benefits, benefit],
      };
    });
  }

  function addFaqEntry(question = "") {
    setForm((current) => {
      if (!current || current.faqs.length >= JOB_FAQ_MAX) return current;
      return {
        ...current,
        faqs: [...current.faqs, { question, answer: "" }],
      };
    });
  }

  function removeFaqEntry(index: number) {
    setForm((current) => {
      if (!current) return current;
      return {
        ...current,
        faqs: current.faqs.filter((_, itemIndex) => itemIndex !== index),
      };
    });
  }

  function updateFaqEntry(
    index: number,
    key: keyof JobFaqEntry,
    value: string,
  ) {
    setForm((current) => {
      if (!current) return current;
      return {
        ...current,
        faqs: current.faqs.map((entry, itemIndex) =>
          itemIndex === index ? { ...entry, [key]: value } : entry,
        ),
      };
    });
  }

  function applyFaqExample(question: string) {
    setForm((current) => {
      if (!current) return current;
      const emptyIndex = current.faqs.findIndex(
        (entry) => !entry.question.trim() && !entry.answer.trim(),
      );
      if (emptyIndex >= 0) {
        return {
          ...current,
          faqs: current.faqs.map((entry, itemIndex) =>
            itemIndex === emptyIndex ? { ...entry, question } : entry,
          ),
        };
      }
      if (current.faqs.length >= JOB_FAQ_MAX) return current;
      return {
        ...current,
        faqs: [...current.faqs, { question, answer: "" }],
      };
    });
  }

  async function handleLogout() {
    try {
      sessionStorage.removeItem("wnj-shop-bootstrap");
    } catch {
      // ignore
    }
    clearCachedImprovementReports();
    if (adminView) {
      await fetch("/api/admin/exit-shop-view", {
        method: "POST",
        credentials: "include",
      });
      window.location.href = "/admin/jobs";
      return;
    }
    await fetch("/api/shop-logout", { method: "POST", credentials: "include" });
    router.replace("/shop-login");
  }

  async function handleReturnToAdmin() {
    try {
      sessionStorage.removeItem("wnj-shop-bootstrap");
    } catch {
      // ignore
    }
    await fetch("/api/admin/exit-shop-view", {
      method: "POST",
      credentials: "include",
    });
    window.location.href = "/admin/jobs";
  }

  async function handleBoost() {
    if (!jobId || boostRemaining <= 0) return;
    setBoostLoading(true);
    setBoostMessage("");
    try {
      const response = await fetch("/api/shop-dashboard/boost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ jobId }),
      });
      const data = (await response.json()) as {
        message?: string;
        sapporoRank?: number | null;
        sapporoTotal?: number;
        districtRank?: number | null;
        districtTotal?: number;
        boostRemaining?: number;
        boostLimit?: number;
      };

      if (!response.ok) {
        if (typeof data.boostRemaining === "number") {
          setBoostRemaining(data.boostRemaining);
        }
        if (typeof data.boostLimit === "number") {
          setBoostLimit(data.boostLimit);
        }
        throw new Error(data.message ?? "上位表示の適用に失敗しました。");
      }

      setSapporoRank(
        typeof data.sapporoRank === "number" ? data.sapporoRank : null,
      );
      if (typeof data.sapporoTotal === "number") {
        setSapporoTotal(data.sapporoTotal);
      }
      setDistrictRank(
        typeof data.districtRank === "number" ? data.districtRank : null,
      );
      if (typeof data.districtTotal === "number") {
        setDistrictTotal(data.districtTotal);
      }
      setBoostRemaining(data.boostRemaining ?? boostRemaining);
      setBoostLimit(data.boostLimit ?? boostLimit);
      setBoostMessage(data.message ?? "上位表示を適用しました。");
      window.dispatchEvent(new Event(JOBS_UPDATED_EVENT));
    } catch (error) {
      setBoostMessage(
        error instanceof Error
          ? error.message
          : "上位表示の適用に失敗しました。",
      );
    } finally {
      setBoostLoading(false);
    }
  }

  async function persistForm(nextForm: ShopForm) {
    if (!(await ensureShopSession())) {
      throw new SessionExpiredError();
    }
    const promoted = await promoteTempImagesInPayload(toPayload(nextForm));
    const { job } = await readJson<{ job: Job }>(
      await fetch("/api/shop-dashboard/job", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(promoted),
      }),
    );
    if (!job?.id) {
      throw new Error("保存に失敗しました。");
    }
    setForm(toForm(job));
    setPublishedJob(job);
    window.dispatchEvent(new Event(JOBS_UPDATED_EVENT));
    return job;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    if (!(await ensureShopSession())) return;
    setMessage("");
    if (!form.salary.trim() || !form.lineUrl.trim()) {
      setMessage("時給とLINE URLは必須です。");
      return;
    }
    requestScrollToTop();
    setShowPreview(true);
  }

  async function handleConfirmPublish() {
    if (!form || publishLockRef.current || loading) return;
    if (!(await ensureShopSession())) return;
    publishLockRef.current = true;
    setLoading(true);
    setMessage("");
    try {
      const savedJob = await persistForm(form);
      if (!savedJob?.id) {
        throw new Error("保存に失敗しました。");
      }
      await refreshAfterSave();
      requestScrollToTop();
      setShowPreview(false);
      setIsFormOpen(false);
      clearShopJobFormDraft();
      setMessage("求人情報を更新しました。");
    } catch (error) {
      requestScrollToTop();
      setShowPreview(false);
      if (isSessionExpiredError(error)) {
        handleSessionExpired({ formToSave: form, openForm: true, preview: true });
        return;
      }
      setMessage(error instanceof Error ? error.message : "保存に失敗しました。");
    } finally {
      setLoading(false);
      publishLockRef.current = false;
    }
  }

  async function handleTopImageUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    if (!file || !jobId || !form) return;
    setUploadingTopImage(true);
    setMessage("");
    try {
      const imageUrl = await uploadTempImage({
        file,
        uploadType: "top-image",
        ownerId: jobId,
      });
      setForm({ ...form, imageUrl });
      setMessage("店舗トップ画像を選択しました（確定まで公開反映されません）。");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "店舗トップ画像のアップロードに失敗しました。",
      );
    } finally {
      setUploadingTopImage(false);
      event.target.value = "";
    }
  }

  async function handleTopImageRemove() {
    if (!form || !form.imageUrl) return;
    if (!window.confirm("店舗トップ画像を削除しますか？（確定するまで公開内容は変わりません）")) {
      return;
    }
    setForm({ ...form, imageUrl: "" });
    setMessage("店舗トップ画像を削除候補にしました（確定まで公開反映されません）。");
  }

  async function handleRecruiterImageUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    if (!file || !jobId || !form) return;
    setUploadingRecruiterImage(true);
    setMessage("");
    try {
      const imageUrl = await uploadTempImage({
        file,
        uploadType: "recruiter-image",
        ownerId: jobId,
      });
      setForm({ ...form, recruiterImage: imageUrl });
      setMessage("採用担当者の顔写真を選択しました（確定まで公開反映されません）。");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "採用担当者の顔写真のアップロードに失敗しました。",
      );
    } finally {
      setUploadingRecruiterImage(false);
      event.target.value = "";
    }
  }

  async function handleRecruiterImageRemove() {
    if (!form || !form.recruiterImage) return;
    setForm({ ...form, recruiterImage: "" });
    setMessage("採用担当者の顔写真を削除候補にしました（確定まで公開反映されません）。");
  }

  async function handleStoreImagesUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const files = event.target.files;
    if (!files?.length || !jobId || !form) return;
    setUploadingStoreImages(true);
    setMessage("");
    try {
      const uploadedUrls: string[] = [];
      for (const file of Array.from(files)) {
        const publicUrl = await uploadTempImage({
          file,
          uploadType: "store-image",
          ownerId: jobId,
        });
        uploadedUrls.push(publicUrl);
      }
      setField("storeImages", [...form.storeImages, ...uploadedUrls]);
      setMessage(
        `${uploadedUrls.length}枚の店舗ギャラリー画像を追加しました（確定まで公開反映されません）。`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "店舗ギャラリー画像の追加に失敗しました。",
      );
    } finally {
      setUploadingStoreImages(false);
      event.target.value = "";
    }
  }

  if (showViewPreview && publishedJob) {
    const previewJob = form
      ? buildPreviewJobFromShopForm(form, publishedJob)
      : publishedJob;
    return (
      <JobListingPreview
        job={previewJob}
        mode="edit"
        backLabel="ダッシュボードに戻る"
        onBack={() => {
          requestScrollToTop();
          setShowViewPreview(false);
        }}
      />
    );
  }

  if (showPreview && publishedJob && form) {
    const previewJob = buildPreviewJobFromShopForm(form, publishedJob);
    return (
      <JobListingPreview
        job={previewJob}
        mode="edit"
        submitting={loading}
        onBack={() => {
          requestScrollToTop();
          setShowPreview(false);
        }}
        onConfirm={() => {
          void handleConfirmPublish();
        }}
      />
    );
  }

  // Auth cookie must be verified before showing the dashboard or job editor.
  if (!authVerified) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <p className="text-sm font-medium text-gold-dark">店舗ダッシュボード</p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-charcoal">
            読み込み中…
          </h1>
        </div>
        <div className="space-y-4">
          <div className="h-16 animate-pulse rounded-2xl border border-gold/20 bg-white" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((key) => (
              <div
                key={key}
                className="h-20 animate-pulse rounded-xl border border-gold/20 bg-white"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const displayShopName = form?.shopName ?? shellShopName ?? "店舗";
  const displayDistrict = formatDistrictLabel(
    form?.district ?? shellDistrict,
  );

  const isPublished = shellPublished ?? true;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      {adminView ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-900">
            運営管理者としてこの店舗を表示中
          </p>
          <button
            type="button"
            onClick={() => void handleReturnToAdmin()}
            className="rounded-full border border-amber-400/80 bg-white px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
          >
            管理画面へ戻る
          </button>
        </div>
      ) : null}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gold-dark">店舗ダッシュボード</p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-charcoal">
            {displayShopName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isLightPlan
              ? "自店舗の求人情報と応募数を確認できます。"
              : "自店舗の求人情報と応募・表示回数を確認できます。"}
          </p>
          <p className="mt-2 inline-flex items-center gap-2 text-xs font-medium">
            <span
              className={`rounded-full px-2.5 py-1 ${
                isPublished
                  ? "bg-[#047a3b]/10 text-[#047a3b]"
                  : "bg-zinc-200 text-muted"
              }`}
            >
              {isPublished ? "公開中" : "非公開"}
            </span>
            <span className="rounded-full border border-gold/30 bg-ivory px-2.5 py-1 text-gold-dark">
              {planDefinition.label}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              if (!publishedJob) {
                setMessage("求人情報の読み込み後にプレビューできます。");
                return;
              }
              requestScrollToTop();
              setShowViewPreview(true);
            }}
            disabled={!publishedJob || jobLoading}
            className="rounded-full border border-gold/35 bg-white px-4 py-2 text-sm font-medium text-gold-dark hover:bg-ivory disabled:cursor-not-allowed disabled:opacity-50"
          >
            プレビュー
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-gold/35 px-4 py-2 text-sm font-medium text-gold-dark hover:bg-ivory"
          >
            {adminView ? "管理画面へ戻る" : "ログアウト"}
          </button>
        </div>
      </div>

      {message && (
        <p
          className={`mb-4 rounded-xl px-3 py-2 text-sm ${
            message.includes("保存しました") ||
            message.includes("更新しました") ||
            message.includes("アップロードしました") ||
            message.includes("選択しました") ||
            message.includes("追加しました") ||
            message.includes("削除しました") ||
            message.includes("削除候補") ||
            message.includes("復元しました")
              ? "border border-green-200 bg-green-50 text-green-800"
              : "border border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {message}
        </p>
      )}

      <div className="mb-8 overflow-hidden rounded-2xl border border-gold/25 bg-white shadow-gold">
        <button
          type="button"
          onClick={() => {
            if (!form) return;
            void (async () => {
              if (!isFormOpen && !(await ensureShopSession())) return;
              setIsFormOpen((current) => !current);
            })();
          }}
          disabled={!form || jobLoading}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-ivory/60 disabled:cursor-wait disabled:opacity-70 sm:px-6"
          aria-expanded={isFormOpen}
        >
          <span className="text-lg font-semibold text-charcoal">
            {jobLoading && !form ? "求人情報を読み込み中…" : "求人情報の編集"}
          </span>
          <span className="text-sm text-gold-dark" aria-hidden="true">
            {isFormOpen ? "▲" : "▼"}
          </span>
        </button>

        {isFormOpen && form && (
          <form
            onSubmit={handleSubmit}
            className="space-y-6 border-t border-gold/15 px-5 py-5 sm:px-6 sm:py-6"
          >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="shopName" className={labelClass}>店舗名</label>
            <input
              id="shopName"
              value={form.shopName}
              readOnly
              className={readonlyInputClass}
              aria-readonly="true"
            />
          </div>
          <div>
            <label htmlFor="area" className={labelClass}>エリア</label>
            <input
              id="area"
              value={FIXED_AREA}
              readOnly
              className={readonlyInputClass}
              aria-readonly="true"
            />
          </div>
          <div>
            <label htmlFor="district" className={labelClass}>地区</label>
            <input
              id="district"
              value={formatDistrictLabel(form.district)}
              readOnly
              className={readonlyInputClass}
              aria-readonly="true"
            />
          </div>
          <div>
            <label htmlFor="jobType" className={labelClass}>職種</label>
            <input
              id="jobType"
              value={form.jobType}
              readOnly
              className={readonlyInputClass}
              aria-readonly="true"
            />
          </div>
          <div>
            <label htmlFor="salary" className={labelClass}>時給（一覧・見出し用）</label>
            <HourlyPayInput
              id="salary"
              value={form.salary}
              onChange={(next) => setField("salary", next)}
              suffix={HOURLY_PAY_SUFFIX_PLAIN}
              inputClassName={inputClass}
              required
            />
          </div>
          <div>
            <label htmlFor="regularHourlyPay" className={labelClass}>本入時給</label>
            <HourlyPayInput
              id="regularHourlyPay"
              value={form.regularHourlyPay}
              onChange={(next) => setField("regularHourlyPay", next)}
              suffix={HOURLY_PAY_SUFFIX_FROM}
              inputClassName={inputClass}
              placeholder="例）1800"
            />
          </div>
          <div>
            <label htmlFor="trialHourlyPay" className={labelClass}>体入時給</label>
            <HourlyPayInput
              id="trialHourlyPay"
              value={form.trialHourlyPay}
              onChange={(next) => setField("trialHourlyPay", next)}
              suffix={HOURLY_PAY_SUFFIX_FROM}
              inputClassName={inputClass}
              placeholder="例）1500"
            />
          </div>
          <div>
            <label htmlFor="backPayDetails" className={labelClass}>各種バック</label>
            <textarea
              id="backPayDetails"
              value={form.backPayDetails}
              onChange={(e) => setField("backPayDetails", e.target.value)}
              rows={2}
              className={inputClass}
              placeholder="例）ドリンクバック・同伴バックあり"
            />
          </div>
          <div>
            <label htmlFor="salaryPaymentMethod" className={labelClass}>給与支払方法</label>
            <input
              id="salaryPaymentMethod"
              value={form.salaryPaymentMethod}
              onChange={(e) => setField("salaryPaymentMethod", e.target.value)}
              className={inputClass}
              placeholder="例）月末締め翌月払い / 手渡し"
            />
          </div>
          <div>
            <label htmlFor="minWorkDays" className={labelClass}>最低勤務日数</label>
            <input
              id="minWorkDays"
              value={form.minWorkDays}
              onChange={(e) => setField("minWorkDays", e.target.value)}
              className={inputClass}
              placeholder="例）週2日〜"
            />
          </div>
          <div>
            <label htmlFor="access" className={labelClass}>アクセス</label>
            <input id="access" value={form.access} onChange={(e) => setField("access", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="businessHours" className={labelClass}>営業時間</label>
            <input id="businessHours" value={form.businessHours} onChange={(e) => setField("businessHours", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="workHours" className={labelClass}>勤務時間</label>
            <input
              id="workHours"
              value={form.workHours}
              onChange={(e) => setField("workHours", e.target.value)}
              className={inputClass}
              placeholder="例）20:00〜LAST（実働）"
            />
          </div>
          <div>
            <label htmlFor="openDate" className={labelClass}>オープン日</label>
            <input
              id="openDate"
              type="date"
              value={form.openDate}
              readOnly
              className={readonlyInputClass}
              aria-readonly="true"
            />
          </div>
          <div>
            <label htmlFor="ageGroup" className={labelClass}>キャスト年齢</label>
            <input id="ageGroup" value={form.ageGroup} onChange={(e) => setField("ageGroup", e.target.value)} className={inputClass} />
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-gold/20 bg-ivory/50 p-4 sm:p-5">
          <div>
            <p className="text-sm font-semibold text-gold-dark">お店の雰囲気</p>
            <p className="mt-1 text-xs text-muted">
              求人詳細ページに表示されるスライダーです。未設定の場合は中央（3）から始められます。
            </p>
          </div>
          {ATMOSPHERE_SLIDERS.map((item) => {
            const value = form[item.key];
            return (
              <div key={item.key} className="rounded-2xl border border-gold/20 bg-white p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <label
                    htmlFor={item.key}
                    className="text-sm font-semibold text-charcoal"
                  >
                    {item.label}
                  </label>
                  <span className="rounded-full border border-gold/30 bg-gradient-to-r from-gold/15 to-gold-light/20 px-2.5 py-0.5 text-xs font-semibold text-gold-dark">
                    {value} / 5
                  </span>
                </div>
                <input
                  id={item.key}
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={value}
                  onChange={(event) =>
                    setField(item.key, Number(event.target.value))
                  }
                  className="h-10 w-full cursor-pointer accent-[#c9a962]"
                  aria-valuemin={1}
                  aria-valuemax={5}
                  aria-valuenow={value}
                  aria-label={item.label}
                />
                <div className="mt-1 flex justify-between text-xs font-semibold text-muted sm:text-sm">
                  <span>{item.leftLabel}</span>
                  <span>{item.rightLabel}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <label htmlFor="introductionText" className={labelClass}>紹介文</label>
          <textarea id="introductionText" value={form.introductionText} onChange={(e) => setField("introductionText", e.target.value)} rows={3} className={inputClass} />
        </div>

        <div>
          <label htmlFor="descriptionText" className={labelClass}>どんなお店？</label>
          <textarea id="descriptionText" value={form.descriptionText} onChange={(e) => setField("descriptionText", e.target.value)} rows={5} className={inputClass} />
        </div>

        <div className="rounded-2xl border border-gold/20 bg-ivory/40 p-4">
          <p className={labelClass}>採用担当からのメッセージ</p>
          <p className="mb-4 text-xs text-muted">
            求人詳細ページの「女の子の口コミ」の下に表示されます。
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="recruiterName" className={labelClass}>採用担当者名</label>
              <input
                id="recruiterName"
                value={form.recruiterName}
                onChange={(e) => setField("recruiterName", e.target.value)}
                className={inputClass}
                placeholder="例: 田中 花子"
              />
            </div>
            <div>
              <label htmlFor="recruiterTitle" className={labelClass}>役職</label>
              <input
                id="recruiterTitle"
                value={form.recruiterTitle}
                onChange={(e) => setField("recruiterTitle", e.target.value)}
                className={inputClass}
                placeholder="例: 店長 / 採用担当"
                list="shop-recruiter-title-options"
              />
              <datalist id="shop-recruiter-title-options">
                <option value="店長" />
                <option value="採用担当" />
                <option value="オーナー" />
                <option value="マネージャー" />
              </datalist>
            </div>
          </div>
          <div className="mt-4">
            <p className={labelClass}>顔写真</p>
            <ImageUploadSizeHint className="mb-2 text-xs leading-relaxed text-muted" />
            <input
              ref={recruiterImageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              className="hidden"
              onChange={handleRecruiterImageUpload}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => recruiterImageInputRef.current?.click()}
                disabled={uploadingRecruiterImage}
                className="rounded-full border border-gold/40 bg-white px-4 py-2 text-sm font-medium text-gold-dark disabled:opacity-60"
              >
                {uploadingRecruiterImage ? "処理中..." : "写真を選択"}
              </button>
              {form.recruiterImage && (
                <button
                  type="button"
                  onClick={handleRecruiterImageRemove}
                  disabled={uploadingRecruiterImage}
                  className="rounded-full border border-charcoal/20 bg-white px-4 py-2 text-sm font-medium text-muted hover:text-charcoal disabled:opacity-60"
                >
                  写真を削除
                </button>
              )}
            </div>
            {form.recruiterImage && (
              <img
                src={form.recruiterImage}
                alt="採用担当者プレビュー"
                loading="lazy"
                decoding="async"
                className="mt-4 h-24 w-24 rounded-full border-4 border-gold/30 object-cover"
              />
            )}
          </div>
          <div className="mt-4">
            <label htmlFor="recruiterMessage" className={labelClass}>採用担当からのメッセージ</label>
            <textarea
              id="recruiterMessage"
              value={form.recruiterMessage}
              onChange={(e) => setField("recruiterMessage", e.target.value)}
              rows={6}
              className={inputClass}
              placeholder="応募を迷っている方へのメッセージを入力してください"
            />
          </div>
          <div className="mt-4">
            <label htmlFor="managerComment" className={labelClass}>店長から一言</label>
            <textarea
              id="managerComment"
              value={form.managerComment}
              onChange={(e) => setField("managerComment", e.target.value)}
              rows={4}
              className={inputClass}
              placeholder="LINE配信や店舗詳細に表示されます"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-gold/20 bg-ivory/40 p-4">
          <p className={labelClass}>店舗トップ画像</p>
          <p className="mb-3 text-xs text-muted">
            求人一覧カードと求人詳細ページ最上部に表示するメイン画像です。1枚のみ設定でき、差し替えも可能です。
          </p>
          <ImageUploadSizeHint className="mb-3 text-xs leading-relaxed text-muted" />
          <input
            ref={topImageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={handleTopImageUpload}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => topImageInputRef.current?.click()}
              disabled={uploadingTopImage}
              className="rounded-full border border-gold/40 bg-white px-4 py-2 text-sm font-medium text-gold-dark disabled:opacity-60"
            >
              {uploadingTopImage ? "処理中..." : "写真を選択"}
            </button>
            {form.imageUrl && (
              <button
                type="button"
                onClick={handleTopImageRemove}
                disabled={uploadingTopImage}
                className="rounded-full border border-charcoal/20 bg-white px-4 py-2 text-sm font-medium text-muted hover:text-charcoal disabled:opacity-60"
              >
                画像を削除
              </button>
            )}
          </div>
          {form.imageUrl ? (
            <img
              src={form.imageUrl}
              alt="店舗トップ画像プレビュー"
              loading="lazy"
              decoding="async"
              className="mt-4 h-40 w-full rounded-xl object-cover"
            />
          ) : (
            <p className="mt-3 rounded-xl border border-dashed border-gold/25 bg-white px-3 py-4 text-center text-sm text-muted">
              「写真を選択」から店舗トップ画像を登録できます
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-gold/20 bg-ivory/40 p-4">
          <p className={labelClass}>店舗ギャラリー</p>
          <p className="mb-3 text-xs text-muted">
            求人詳細ページで店舗の雰囲気が分かる写真を複数枚表示します。
          </p>
          <ImageUploadSizeHint className="mb-3 text-xs leading-relaxed text-muted" />
          <input ref={storeImageInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple className="hidden" onChange={handleStoreImagesUpload} />
          <button type="button" onClick={() => storeImageInputRef.current?.click()} disabled={uploadingStoreImages} className="rounded-full border border-gold/40 bg-white px-4 py-2 text-sm font-medium text-gold-dark">
            {uploadingStoreImages ? "追加中..." : "画像追加"}
          </button>
          {form.storeImages.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-gold/25 bg-white px-3 py-4 text-center text-sm text-muted">
              「画像追加」から店舗ギャラリーに写真を登録できます
            </p>
          ) : (
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {form.storeImages.map((imageUrl, index) => (
                <li key={`${imageUrl}-${index}`} className="overflow-hidden rounded-xl border border-gold/25 bg-white">
                  <img
                    src={imageUrl}
                    alt={`店舗ギャラリー ${index + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <button type="button" onClick={() => setField("storeImages", form.storeImages.filter((_, i) => i !== index))} className="w-full px-2 py-2 text-xs text-muted hover:text-charcoal">削除</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-gold/20 bg-ivory p-4">
          <p className="text-sm font-semibold text-gold-dark">公式SNS</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ["xUrl", "X"],
              ["instagramUrl", "Instagram"],
              ["tiktokUrl", "TikTok"],
              ["youtubeUrl", "YouTube"],
              ["websiteUrl", "Webサイト"],
            ].map(([key, label]) => (
              <div key={key}>
                <label className={labelClass}>{label}</label>
                <input
                  type="url"
                  value={form[key as keyof ShopForm] as string}
                  onChange={(e) => setField(key as keyof ShopForm, e.target.value as never)}
                  className={inputClass}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-gold/20 bg-ivory/40 p-4">
          <p className="text-sm font-semibold text-gold-dark">募集要項（基本情報）</p>
          <p className="text-xs text-muted">
            職種・給与・勤務時間は上の既存項目を共通利用します。未入力の項目は求人詳細に表示されません。
          </p>
          <div>
            <label htmlFor="employmentType" className={labelClass}>雇用形態</label>
            <input
              id="employmentType"
              value={form.employmentType}
              onChange={(e) => setField("employmentType", e.target.value)}
              className={inputClass}
              placeholder="例）アルバイト・パート"
            />
          </div>
          <div>
            <label htmlFor="requirements" className={labelClass}>応募資格</label>
            <textarea
              id="requirements"
              value={form.requirements}
              onChange={(e) => setField("requirements", e.target.value)}
              rows={3}
              className={inputClass}
              placeholder="1行1項目（例：20歳以上）"
            />
          </div>
          <div>
            <label htmlFor="transportationAllowance" className={labelClass}>交通費</label>
            <input
              id="transportationAllowance"
              value={form.transportationAllowance}
              onChange={(e) => setField("transportationAllowance", e.target.value)}
              className={inputClass}
              placeholder="例）全額支給 / 実費支給"
            />
          </div>
          <div>
            <label htmlFor="workDays" className={labelClass}>勤務日</label>
            <input
              id="workDays"
              value={form.workDays}
              onChange={(e) => setField("workDays", e.target.value)}
              className={inputClass}
              placeholder="例）週2日〜 / シフト制"
            />
          </div>
          <div>
            <label htmlFor="holidays" className={labelClass}>休日</label>
            <input
              id="holidays"
              value={form.holidays}
              onChange={(e) => setField("holidays", e.target.value)}
              className={inputClass}
              placeholder="例）店舗カレンダーに準ずる"
            />
          </div>
          <div>
            <label htmlFor="jobDuties" className={labelClass}>仕事内容</label>
            <textarea
              id="jobDuties"
              value={form.jobDuties}
              onChange={(e) => setField("jobDuties", e.target.value)}
              rows={3}
              className={inputClass}
              placeholder="例）接客・ドリンク提供・会話など"
            />
          </div>
        </div>

        <div>
          <p className={labelClass}>待遇</p>
          <p className="mb-2 text-xs text-muted">
            日払い・週1・終電上がり・送迎・未経験・学生・Wワーク・お酒NG・ノルマなし・衣装貸与などはこちらから選択できます。
          </p>
          <div className="space-y-4">
            {BENEFIT_CATEGORIES.map((category) => (
              <div key={category.title}>
                <p className="mb-2 text-xs font-semibold text-gold-dark">{category.title}</p>
                <div className="flex flex-wrap gap-2">
                  {category.items.map((benefit) => (
                    <label key={benefit} className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-gold/25 bg-white px-2.5 py-1 text-sm font-medium">
                      <input type="checkbox" checked={form.benefits.includes(benefit)} onChange={() => toggleBenefit(benefit)} />
                      {benefit}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <textarea value={form.otherBenefits} onChange={(e) => setField("otherBenefits", e.target.value)} rows={3} placeholder="その他待遇（1行1項目）" className={`${inputClass} mt-3`} />

          <div className="mt-5 space-y-4 rounded-2xl border border-gold/20 bg-ivory/40 p-4">
            <p className="text-sm font-semibold text-gold-dark">勤務・応募条件（任意）</p>
            <div>
              <label htmlFor="costumeUniform" className={labelClass}>衣装／制服</label>
              <input
                id="costumeUniform"
                value={form.costumeUniform}
                onChange={(e) => setField("costumeUniform", e.target.value)}
                className={inputClass}
                placeholder="例）ドレス貸与 / 私服OK"
              />
            </div>
            <div>
              <label htmlFor="trialVisitAvailable" className={labelClass}>体験入店</label>
              <select
                id="trialVisitAvailable"
                value={form.trialVisitAvailable}
                onChange={(e) =>
                  setField(
                    "trialVisitAvailable",
                    e.target.value as TrialVisitChoice,
                  )
                }
                className={inputClass}
              >
                <option value="">未設定</option>
                <option value="yes">可能</option>
                <option value="no">不可</option>
              </select>
            </div>
            <div>
              <label htmlFor="trialVisitNotes" className={labelClass}>
                体験入店時の条件・注意事項
              </label>
              <textarea
                id="trialVisitNotes"
                value={form.trialVisitNotes}
                onChange={(e) => setField("trialVisitNotes", e.target.value)}
                rows={3}
                className={inputClass}
                placeholder="例）身分証必須・当日給与支給など"
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-gold/20 bg-ivory/40 p-4">
          <div>
            <p className={labelClass}>よくある質問</p>
            <p className="mt-1 text-xs text-muted">
              応募前によく聞かれる内容を登録できます（最大{JOB_FAQ_MAX}件）。質問と回答の両方が入っている項目だけ公開されます。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {FAQ_QUESTION_EXAMPLES.map((example) => {
              const used = form.faqs.some(
                (entry) => entry.question.trim() === example,
              );
              return (
                <button
                  key={example}
                  type="button"
                  disabled={used || form.faqs.length >= JOB_FAQ_MAX}
                  onClick={() => applyFaqExample(example)}
                  className="rounded-full border border-gold/30 bg-white px-3 py-1.5 text-left text-xs text-charcoal transition enabled:hover:border-gold enabled:hover:bg-gold-light/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {example}
                </button>
              );
            })}
          </div>
          <div className="space-y-3">
            {form.faqs.map((entry, index) => (
              <div
                key={`faq-${index}`}
                className="space-y-2 rounded-2xl border border-gold/20 bg-white p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-gold-dark">
                    質問 {index + 1}
                  </p>
                  <button
                    type="button"
                    onClick={() => removeFaqEntry(index)}
                    className="text-xs font-medium text-muted underline-offset-2 hover:text-charcoal hover:underline"
                  >
                    削除
                  </button>
                </div>
                <input
                  value={entry.question}
                  onChange={(e) =>
                    updateFaqEntry(index, "question", e.target.value)
                  }
                  className={inputClass}
                  placeholder="例）未経験でも応募できますか？"
                  maxLength={120}
                />
                <textarea
                  value={entry.answer}
                  onChange={(e) =>
                    updateFaqEntry(index, "answer", e.target.value)
                  }
                  rows={3}
                  className={inputClass}
                  placeholder="回答を入力"
                  maxLength={800}
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => addFaqEntry()}
            disabled={form.faqs.length >= JOB_FAQ_MAX}
            className="rounded-full border border-gold/40 bg-white px-4 py-2 text-sm font-semibold text-charcoal transition enabled:hover:border-gold disabled:cursor-not-allowed disabled:opacity-40"
          >
            質問を追加（{form.faqs.length}/{JOB_FAQ_MAX}）
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="phone" className={labelClass}>電話番号</label>
            <input id="phone" type="tel" value={form.phone} onChange={(e) => setField("phone", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="lineUrl" className={labelClass}>LINE URL</label>
            <input id="lineUrl" type="url" value={form.lineUrl} onChange={(e) => setField("lineUrl", e.target.value)} className={inputClass} required />
          </div>
        </div>

        <button type="submit" disabled={loading || uploadingTopImage || uploadingRecruiterImage || uploadingStoreImages} className="w-full rounded-full bg-gradient-to-r from-gold to-gold-dark px-6 py-3 text-sm font-semibold text-white shadow-gold disabled:opacity-60 sm:w-auto">
          変更内容を確認する
        </button>
          </form>
        )}
      </div>

      <div className="mb-8">
        <ShopGirlReviewsManager labelClass={labelClass} inputClass={inputClass} />
      </div>

      <section className="mb-8 space-y-3">
        <h2 className="text-lg font-semibold text-charcoal">
          {isLightPlan ? "応募数（累計）" : "応募・表示回数（累計）"}
        </h2>
        <dl
          className={`grid gap-3 rounded-2xl border border-gold/20 bg-white p-4 sm:grid-cols-2 ${
            isLightPlan ? "lg:grid-cols-3" : "lg:grid-cols-4"
          }`}
        >
          <div>
            <dt className="text-xs text-muted">LINE応募数</dt>
            <dd className="text-lg font-semibold text-[#047a3b]">
              {metricsLoading ? (
                <span className="mt-1 inline-block h-6 w-16 animate-pulse rounded bg-gold/20" />
              ) : (
                applicationDetail?.line ?? 0
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">電話応募数</dt>
            <dd className="text-lg font-semibold text-gold-dark">
              {metricsLoading ? (
                <span className="mt-1 inline-block h-6 w-16 animate-pulse rounded bg-gold/20" />
              ) : (
                applicationDetail?.phone ?? 0
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">合計応募数</dt>
            <dd className="text-lg font-semibold text-charcoal">
              {metricsLoading ? (
                <span className="mt-1 inline-block h-6 w-16 animate-pulse rounded bg-gold/20" />
              ) : (
                applicationDetail?.total ?? 0
              )}
            </dd>
          </div>
          {!isLightPlan && (
          <div>
            <dt className="text-xs text-muted">表示回数（累計）</dt>
            <dd className="text-lg font-semibold text-charcoal">
              {metricsLoading ? (
                <span className="mt-1 inline-block h-6 w-16 animate-pulse rounded bg-gold/20" />
              ) : (
                viewCount
              )}
            </dd>
          </div>
          )}
        </dl>
      </section>

      <ShopLineNotifyStatus />

      <section className="mb-8 rounded-2xl border border-gold/30 bg-gradient-to-br from-charcoal via-[#1f1a12] to-[#2d2618] p-5 shadow-gold sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm font-medium text-gold-light/90">
                  札幌内表示順位
                </p>
                {metricsLoading ? (
                  <div className="mt-2 h-10 w-28 animate-pulse rounded bg-white/20" />
                ) : (
                  <p className="mt-1 font-serif text-3xl font-semibold text-white">
                    {sapporoRank == null ? (
                      <span className="text-2xl text-gold-light/80">—</span>
                    ) : (
                      <>
                        {sapporoRank}
                        <span className="ml-1 text-lg font-medium text-gold-light">
                          位
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>
              <div>
                <p className="text-sm font-medium text-gold-light/90">
                  エリア内表示順位
                </p>
                {metricsLoading ? (
                  <div className="mt-2 h-10 w-36 animate-pulse rounded bg-white/20" />
                ) : (
                  <p className="mt-1 font-serif text-3xl font-semibold text-white">
                    <span className="mr-2 text-base font-medium text-gold-light/90">
                      {displayDistrict || "—"}内
                    </span>
                    {districtRank == null ? (
                      <span className="text-2xl text-gold-light/80">—</span>
                    ) : (
                      <>
                        {districtRank}
                        <span className="ml-1 text-lg font-medium text-gold-light">
                          位
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>
            <p className="mt-3 inline-flex rounded-full border border-gold/40 bg-black/25 px-3 py-1 text-xs font-medium text-gold-light">
              掲載プラン：{planDefinition.label}（{planDefinition.priceLabel}）
            </p>
          </div>
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <p className="text-center text-sm font-medium text-gold-light sm:text-right">
              本日の上位表示
            </p>
            {metricsLoading ? (
              <div className="h-8 w-40 animate-pulse rounded bg-white/20" />
            ) : (
              <p
                className="text-center font-serif text-lg tracking-wide text-white sm:text-right"
                aria-label={`本日の上位表示 ${boostLimit - boostRemaining} / ${boostLimit}回`}
              >
                {"★".repeat(Math.max(0, boostLimit - boostRemaining))}
                {"☆".repeat(Math.max(0, boostRemaining))}
                <span className="ml-2 text-sm font-sans font-medium text-gold-light">
                  {boostLimit - boostRemaining} / {boostLimit}回
                </span>
              </p>
            )}
            <p className="text-center text-xs text-gold-light/80 sm:text-right">
              {metricsLoading
                ? "読み込み中…"
                : `残り${boostRemaining}回（毎日0:00にリセット）`}
            </p>
            <button
              type="button"
              onClick={handleBoost}
              disabled={boostLoading || metricsLoading || boostRemaining <= 0}
              className="rounded-full border border-gold/50 bg-gradient-to-r from-gold to-gold-dark px-5 py-2.5 text-sm font-semibold text-charcoal shadow-gold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {boostLoading ? "適用中..." : "上位表示する"}
            </button>
          </div>
        </div>
        {boostMessage && (
          <p
            className={`mt-4 rounded-xl px-3 py-2 text-sm ${
              boostMessage.includes("使い切り") || boostMessage.includes("失敗")
                ? "border border-red-300/40 bg-red-950/40 text-red-100"
                : "border border-gold/30 bg-black/20 text-gold-light"
            }`}
          >
            {boostMessage}
          </p>
        )}
        {boostRemaining <= 0 && !boostMessage && (
          <p className="mt-4 rounded-xl border border-red-300/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
            本日の上位表示回数を使い切りました
          </p>
        )}
      </section>

      {SHOW_NOTIFICATION_AUDIENCE && (
        <section className="mb-8 rounded-2xl border border-gold/25 bg-white p-5 shadow-gold sm:p-6">
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            通知対象人数
          </h2>
          <p className="mt-1 text-xs text-muted">
            現在の求人内容・ユーザー希望条件から算出した、実際に送信される想定人数です。
          </p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-gold/20 bg-ivory/60 p-4">
              <dt className="text-xs text-muted">新着求人通知予定</dt>
              <dd className="mt-1 font-serif text-2xl font-semibold text-charcoal">
                {deferredLoading ? (
                  <span className="inline-block h-8 w-24 animate-pulse rounded bg-gold/20" />
                ) : (
                  <>約{newJobNotifyCount.toLocaleString("ja-JP")}人</>
                )}
              </dd>
            </div>
            <div className="rounded-xl border border-gold/20 bg-ivory/60 p-4">
              <dt className="text-xs text-muted">PickUp通知予定</dt>
              <dd className="mt-1 font-serif text-2xl font-semibold text-charcoal">
                {deferredLoading ? (
                  <span className="inline-block h-8 w-24 animate-pulse rounded bg-gold/20" />
                ) : (
                  <>約{pickupNotifyCount.toLocaleString("ja-JP")}人</>
                )}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* 表示内容のプラン判定はサーバー側（API）が行う。
          ライト＝簡易分析、スタンダード以上＝分析＋改善レポート。 */}
      <ShopImprovementReport
        jobId={jobId}
        monthlyApplications={monthlyApplicationStats}
        monthlyApplicationsLoading={deferredLoading}
        lightPlan={!analyticsEnabled}
        jobPlan={jobPlan}
      />

      <p className="mt-6 text-center text-xs text-muted">
        <Link href="/" className="text-gold-dark hover:underline">トップページへ</Link>
      </p>
    </div>
  );
}
