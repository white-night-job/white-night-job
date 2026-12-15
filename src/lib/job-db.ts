import { rowToChatRecommend } from "@/lib/chat-recommend-db";
import { inferJobPlan, isUncontractedPlan, parseJobPlan } from "@/lib/job-plan";
import { resolveJobListingStatus } from "@/lib/job-listing-status";
import { safeDecryptShopPassword } from "@/lib/shop-credentials";
import {
  FIXED_AREA,
  JOB_FAQ_MAX,
  type CastVoiceEntry,
  type District,
  type Job,
  type JobFaqEntry,
  type JobType,
} from "@/types/job";

export type JobPayload = {
  shopName: string;
  district: District;
  jobType: JobType;
  salary: string;
  benefits: string[];
  otherBenefits?: string[];
  introductionText?: string;
  descriptionText?: string;
  castVoices?: CastVoiceEntry[];
  businessHours?: string;
  ageGroup?: string;
  customerPersonalityLevel?: number;
  customerAgeLevel?: number;
  customerRegularLevel?: number;
  imageUrl?: string;
  storeImages?: string[];
  recruiterName?: string;
  recruiterTitle?: string;
  recruiterImage?: string;
  recruiterMessage?: string;
  managerComment?: string;
  phone?: string;
  address?: string;
  access?: string;
  xUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  youtubeUrl?: string;
  websiteUrl?: string;
  lineUrl: string;
  workHours?: string;
  requirements?: string[];
  isVerified?: boolean;
  plan?: string;
  regularHourlyPay?: string;
  trialHourlyPay?: string;
  backPayDetails?: string;
  salaryPaymentMethod?: string;
  minWorkDays?: string;
  costumeUniform?: string;
  /** null clears; undefined leaves unchanged on partial updates that omit the key */
  trialVisitAvailable?: boolean | null;
  trialVisitNotes?: string;
  employmentType?: string;
  transportationAllowance?: string;
  workDays?: string;
  holidays?: string;
  jobDuties?: string;
  faqs?: JobFaqEntry[];
};

type JobRow = {
  id: string;
  shop_name: string;
  area: string;
  district: District;
  job_type: JobType;
  title: string;
  salary: string;
  work_hours: string;
  business_hours: string | null;
  age_group: string | null;
  customer_personality_level: number | null;
  customer_age_level: number | null;
  customer_regular_level: number | null;
  introduction_text: string | null;
  description_text: string | null;
  description: string | null;
  /** Legacy text column — may be absent in some DBs; prefer cast_voices. */
  cast_voice?: string | null;
  cast_voices?: unknown;
  store_images?: unknown;
  requirements: string[] | null;
  benefits: string[] | null;
  other_benefits: string[] | null;
  is_verified: boolean;
  image_url: string | null;
  recruiter_name: string | null;
  recruiter_title: string | null;
  recruiter_image: string | null;
  recruiter_message: string | null;
  manager_comment: string | null;
  phone: string | null;
  address: string | null;
  map_lat?: number | null;
  map_lng?: number | null;
  map_place_id?: string | null;
  map_geocoded_address?: string | null;
  map_geocoded_at?: string | null;
  access: string | null;
  x_url: string | null;
  instagram_url: string | null;
  tiktok_url: string | null;
  youtube_url: string | null;
  website_url: string | null;
  line_url: string;
  posted_at: string;
  created_at?: string;
  updated_at?: string;
  open_date?: string | null;
  pickup_enabled?: boolean | null;
  listing_priority?: string | null;
  plan?: string | null;
  line_recommend_notify?: boolean | null;
  new_listing_enabled?: boolean | null;
  shop_login_id?: string | null;
  shop_login_password?: string | null;
  chat_recommend_enabled?: boolean | null;
  chat_recommend_priority?: number | null;
  chat_recommend_comment?: string | null;
  chat_recommend_beginner?: boolean | null;
  chat_recommend_no_alcohol_ok?: boolean | null;
  chat_recommend_shuttle?: boolean | null;
  chat_recommend_privacy?: boolean | null;
  chat_recommend_high_salary?: boolean | null;
  chat_recommend_relaxed?: boolean | null;
  chat_recommend_high_earning?: boolean | null;
  listing_status?: string | null;
  published?: boolean | null;
  regular_hourly_pay?: string | null;
  trial_hourly_pay?: string | null;
  back_pay_details?: string | null;
  salary_payment_method?: string | null;
  min_work_days?: string | null;
  costume_uniform?: string | null;
  trial_visit_available?: boolean | null;
  trial_visit_notes?: string | null;
  employment_type?: string | null;
  transportation_allowance?: string | null;
  work_days?: string | null;
  holidays?: string | null;
  job_duties?: string | null;
  faqs?: unknown;
};

type RowToJobOptions = {
  includeShopLoginPassword?: boolean;
};

function coerceText(value: unknown, fallback = ""): string {
  if (value == null) return fallback;
  const text = String(value).trim();
  return text || fallback;
}

function coerceOptionalText(value: unknown): string | undefined {
  if (value == null) return undefined;
  const text = String(value).trim();
  return text || undefined;
}

function coerceStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item ?? "").trim()).filter(Boolean);
}

export function rowToJob(row: JobRow, options?: RowToJobOptions): Job {
  return {
    id: row.id,
    shopName: row.shop_name,
    area: FIXED_AREA,
    district: row.district,
    jobType: row.job_type,
    title: row.title,
    salary: coerceText(row.salary),
    workHours: coerceText(row.work_hours),
    businessHours: coerceOptionalText(row.business_hours),
    ageGroup: coerceOptionalText(row.age_group),
    customerPersonalityLevel: row.customer_personality_level ?? undefined,
    customerAgeLevel: row.customer_age_level ?? undefined,
    customerRegularLevel: row.customer_regular_level ?? undefined,
    introductionText: coerceOptionalText(row.introduction_text),
    descriptionText:
      coerceOptionalText(row.description_text) ||
      coerceOptionalText(row.description),
    castVoices: resolveCastVoicesFromRow(row),
    castVoice: coerceOptionalText(row.cast_voice),
    faqs: parseJobFaqs(row.faqs),
    requirements: coerceStringArray(row.requirements),
    benefits: coerceStringArray(row.benefits),
    otherBenefits: coerceStringArray(row.other_benefits),
    isVerified: Boolean(row.is_verified),
    imageUrl: coerceOptionalText(row.image_url),
    storeImages: getDisplayStoreImages({ storeImages: undefined, store_images: row.store_images }),
    regularHourlyPay: coerceOptionalText(row.regular_hourly_pay),
    trialHourlyPay: coerceOptionalText(row.trial_hourly_pay),
    backPayDetails: coerceOptionalText(row.back_pay_details),
    salaryPaymentMethod: coerceOptionalText(row.salary_payment_method),
    minWorkDays: coerceOptionalText(row.min_work_days),
    costumeUniform: coerceOptionalText(row.costume_uniform),
    trialVisitAvailable:
      typeof row.trial_visit_available === "boolean"
        ? row.trial_visit_available
        : undefined,
    trialVisitNotes: coerceOptionalText(row.trial_visit_notes),
    employmentType: coerceOptionalText(row.employment_type),
    transportationAllowance: coerceOptionalText(row.transportation_allowance),
    workDays: coerceOptionalText(row.work_days),
    holidays: coerceOptionalText(row.holidays),
    jobDuties: coerceOptionalText(row.job_duties),
    recruiterName: coerceOptionalText(row.recruiter_name),
    recruiterTitle: coerceOptionalText(row.recruiter_title),
    recruiterImage: coerceOptionalText(row.recruiter_image),
    recruiterMessage: coerceOptionalText(row.recruiter_message),
    managerComment: coerceOptionalText(row.manager_comment),
    phone: row.phone ?? undefined,
    address: row.address ?? undefined,
    mapLat:
      typeof row.map_lat === "number" && Number.isFinite(row.map_lat)
        ? row.map_lat
        : undefined,
    mapLng:
      typeof row.map_lng === "number" && Number.isFinite(row.map_lng)
        ? row.map_lng
        : undefined,
    mapPlaceId: coerceOptionalText(row.map_place_id),
    mapGeocodedAddress: coerceOptionalText(row.map_geocoded_address),
    access: row.access ?? undefined,
    xUrl: row.x_url ?? undefined,
    instagramUrl: row.instagram_url ?? undefined,
    tiktokUrl: row.tiktok_url ?? undefined,
    youtubeUrl: row.youtube_url ?? undefined,
    websiteUrl: row.website_url ?? undefined,
    lineUrl: coerceText(row.line_url),
    postedAt: row.posted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    openDate: row.open_date?.trim() || undefined,
    pickupEnabled: row.pickup_enabled ?? false,
    listingPriority:
      row.listing_priority === "priority" || row.listing_priority === "top"
        ? row.listing_priority
        : "normal",
    plan: row.plan
      ? parseJobPlan(row.plan)
      : inferJobPlan({
          listingPriority: row.listing_priority,
          pickupEnabled: row.pickup_enabled,
          chatRecommendEnabled: row.chat_recommend_enabled,
        }),
    lineRecommendNotify: row.line_recommend_notify ?? false,
    newListingEnabled: row.new_listing_enabled ?? true,
    shopLoginId: row.shop_login_id?.trim() || undefined,
    ...(options?.includeShopLoginPassword
      ? {
          // 管理者向け: DBの暗号化値を復号して返す（平文はDBに保存しない）
          shopLoginPassword:
            safeDecryptShopPassword(row.shop_login_password) || undefined,
        }
      : {}),
    chatRecommend: rowToChatRecommend(row),
    listingStatus: resolveJobListingStatus(row),
    published: resolveJobListingStatus(row) === "published",
  };
}

export type ParsedShopCredentials = {
  shop_login_id?: string | null;
  shop_login_password?: string;
  passwordProvided: boolean;
};

export function parseShopCredentialsFromBody(
  body: Record<string, unknown>,
): ParsedShopCredentials {
  const shopLoginIdValue = body.shop_login_id ?? body.shopLoginId;
  const shopLoginPasswordValue =
    body.shop_login_password ?? body.shopLoginPassword;

  const parsed: ParsedShopCredentials = {
    passwordProvided: false,
  };

  if (shopLoginIdValue !== undefined) {
    parsed.shop_login_id = String(shopLoginIdValue).trim() || null;
  }

  if (
    shopLoginPasswordValue !== undefined &&
    String(shopLoginPasswordValue).trim().length > 0
  ) {
    parsed.shop_login_password = String(shopLoginPasswordValue).trim();
    parsed.passwordProvided = true;
  }

  return parsed;
}

export function shopCredentialsToRow(
  credentials: ParsedShopCredentials,
): {
  shop_login_id?: string | null;
  shop_login_password?: string | null;
} {
  const row: {
    shop_login_id?: string | null;
    shop_login_password?: string | null;
  } = {};

  if (credentials.shop_login_id !== undefined) {
    row.shop_login_id = credentials.shop_login_id;
  }

  if (credentials.passwordProvided && credentials.shop_login_password) {
    row.shop_login_password = credentials.shop_login_password;
  }

  return row;
}

function readOptionalString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  return trimmed || undefined;
}

function hasPayloadKey(data: object, ...keys: string[]): boolean {
  return keys.some((key) => Object.prototype.hasOwnProperty.call(data, key));
}

/** Empty string is kept so callers can clear DB columns to null. */
function readPresentOptionalText(
  data: object,
  camel: string,
  snake?: string,
): string | undefined {
  const keys = snake ? [camel, snake] : [camel];
  if (!hasPayloadKey(data, ...keys)) return undefined;
  const record = data as Record<string, unknown>;
  return String(record[camel] ?? (snake ? record[snake] : "") ?? "").trim();
}

function normalizeTrialVisitAvailableInput(
  value: unknown,
): boolean | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

export function hasRecruiterContent(
  job: Pick<
    Job,
    "recruiterName" | "recruiterTitle" | "recruiterImage" | "recruiterMessage"
  >,
): boolean {
  return Boolean(
    job.recruiterName?.trim() ||
      job.recruiterTitle?.trim() ||
      job.recruiterImage?.trim() ||
      job.recruiterMessage?.trim(),
  );
}

export function payloadToRow(
  payload: JobPayload,
  options?: { forDraft?: boolean; plan?: string | null },
) {
  const uncontracted = isUncontractedPlan(options?.plan ?? payload.plan);
  const shopName =
    payload.shopName.trim() || (options?.forDraft ? "（下書き）" : "");
  const salary =
    payload.salary.trim() ||
    (options?.forDraft || uncontracted ? "未設定" : "");
  const lineUrl =
    payload.lineUrl.trim() ||
    (options?.forDraft || uncontracted ? "https://line.me/" : "");
  const title = uncontracted
    ? `${shopName}｜店舗情報`
    : `${shopName}｜${payload.jobType}募集`;

  return {
    shop_name: shopName,
    area: FIXED_AREA,
    district: payload.district,
    job_type: payload.jobType,
    title,
    salary,
    work_hours: payload.workHours ?? "20:00〜LAST",
    business_hours: payload.businessHours?.trim() || null,
    age_group: payload.ageGroup?.trim() || null,
    customer_personality_level: normalizeLevel(payload.customerPersonalityLevel),
    customer_age_level: normalizeLevel(payload.customerAgeLevel),
    customer_regular_level: normalizeLevel(payload.customerRegularLevel),
    introduction_text: payload.introductionText?.trim() || null,
    description_text: payload.descriptionText?.trim() || null,
    description: payload.descriptionText?.trim() || null,
    cast_voices: sanitizeCastVoicesForSave(payload.castVoices ?? []),
    ...(payload.faqs !== undefined
      ? { faqs: sanitizeJobFaqsForSave(payload.faqs) }
      : {}),
    requirements: payload.requirements ?? ["20歳以上"],
    benefits: payload.benefits,
    other_benefits: payload.otherBenefits ?? [],
    // Uncontracted listings must never show verified/優良認定.
    is_verified: uncontracted ? false : payload.isVerified ?? false,
    image_url: payload.imageUrl?.trim() || null,
    store_images: sanitizeStoreImagesForSave(payload.storeImages ?? []),
    recruiter_name: payload.recruiterName?.trim() || null,
    recruiter_title: payload.recruiterTitle?.trim() || null,
    recruiter_image: payload.recruiterImage?.trim() || null,
    recruiter_message: payload.recruiterMessage?.trim() || null,
    manager_comment: payload.managerComment?.trim() || null,
    phone: payload.phone?.trim() || null,
    address: payload.address?.trim() || null,
    access: payload.access?.trim() || null,
    x_url: payload.xUrl?.trim() || null,
    instagram_url: payload.instagramUrl?.trim() || null,
    tiktok_url: payload.tiktokUrl?.trim() || null,
    youtube_url: payload.youtubeUrl?.trim() || null,
    website_url: payload.websiteUrl?.trim() || null,
    line_url: lineUrl,
    ...(payload.regularHourlyPay !== undefined
      ? { regular_hourly_pay: payload.regularHourlyPay.trim() || null }
      : {}),
    ...(payload.trialHourlyPay !== undefined
      ? { trial_hourly_pay: payload.trialHourlyPay.trim() || null }
      : {}),
    ...(payload.backPayDetails !== undefined
      ? { back_pay_details: payload.backPayDetails.trim() || null }
      : {}),
    ...(payload.salaryPaymentMethod !== undefined
      ? {
          salary_payment_method: payload.salaryPaymentMethod.trim() || null,
        }
      : {}),
    ...(payload.minWorkDays !== undefined
      ? { min_work_days: payload.minWorkDays.trim() || null }
      : {}),
    ...(payload.costumeUniform !== undefined
      ? { costume_uniform: payload.costumeUniform.trim() || null }
      : {}),
    ...(payload.trialVisitAvailable !== undefined
      ? { trial_visit_available: payload.trialVisitAvailable }
      : {}),
    ...(payload.trialVisitNotes !== undefined
      ? { trial_visit_notes: payload.trialVisitNotes.trim() || null }
      : {}),
    ...(payload.employmentType !== undefined
      ? { employment_type: payload.employmentType.trim() || null }
      : {}),
    ...(payload.transportationAllowance !== undefined
      ? {
          transportation_allowance:
            payload.transportationAllowance.trim() || null,
        }
      : {}),
    ...(payload.workDays !== undefined
      ? { work_days: payload.workDays.trim() || null }
      : {}),
    ...(payload.holidays !== undefined
      ? { holidays: payload.holidays.trim() || null }
      : {}),
    ...(payload.jobDuties !== undefined
      ? { job_duties: payload.jobDuties.trim() || null }
      : {}),
  };
}

export function normalizeJobPayload(body: unknown): JobPayload {
  const data = body as Partial<JobPayload>;
  return {
    shopName: String(data.shopName ?? ""),
    district: data.district as District,
    jobType: data.jobType as JobType,
    salary: String(data.salary ?? ""),
    benefits: Array.isArray(data.benefits) ? data.benefits.map(String) : [],
    otherBenefits: Array.isArray(data.otherBenefits)
      ? data.otherBenefits.map(String)
      : [],
    introductionText: data.introductionText
      ? String(data.introductionText)
      : undefined,
    descriptionText: data.descriptionText
      ? String(data.descriptionText)
      : undefined,
    castVoices: normalizeCastVoicesInput(
      data.castVoices ??
        (data as { cast_voices?: unknown }).cast_voices,
    ),
    faqs: hasPayloadKey(data, "faqs")
      ? normalizeJobFaqsInput(data.faqs)
      : undefined,
    businessHours: data.businessHours ? String(data.businessHours) : undefined,
    ageGroup: data.ageGroup ? String(data.ageGroup) : undefined,
    customerPersonalityLevel: data.customerPersonalityLevel
      ? Number(data.customerPersonalityLevel)
      : undefined,
    customerAgeLevel: data.customerAgeLevel
      ? Number(data.customerAgeLevel)
      : undefined,
    customerRegularLevel: data.customerRegularLevel
      ? Number(data.customerRegularLevel)
      : undefined,
    imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
    storeImages:
      normalizeStoreImagesInput(
        data.storeImages ?? (data as { store_images?: unknown }).store_images,
      ) ?? [],
    recruiterName: readOptionalString(
      data.recruiterName ?? (data as { recruiter_name?: unknown }).recruiter_name,
    ),
    recruiterTitle: readOptionalString(
      data.recruiterTitle ?? (data as { recruiter_title?: unknown }).recruiter_title,
    ),
    recruiterImage: readOptionalString(
      data.recruiterImage ?? (data as { recruiter_image?: unknown }).recruiter_image,
    ),
    recruiterMessage: readOptionalString(
      data.recruiterMessage ??
        (data as { recruiter_message?: unknown }).recruiter_message,
    ),
    managerComment: readOptionalString(
      data.managerComment ??
        (data as { manager_comment?: unknown }).manager_comment,
    ),
    phone: data.phone ? String(data.phone) : undefined,
    address: data.address ? String(data.address) : undefined,
    access: data.access ? String(data.access) : undefined,
    xUrl: data.xUrl ? String(data.xUrl) : undefined,
    instagramUrl: data.instagramUrl ? String(data.instagramUrl) : undefined,
    tiktokUrl: data.tiktokUrl ? String(data.tiktokUrl) : undefined,
    youtubeUrl: data.youtubeUrl ? String(data.youtubeUrl) : undefined,
    websiteUrl: data.websiteUrl ? String(data.websiteUrl) : undefined,
    lineUrl: String(data.lineUrl ?? ""),
    workHours: data.workHours ? String(data.workHours) : undefined,
    requirements: Array.isArray(data.requirements)
      ? data.requirements.map(String)
      : undefined,
    isVerified: Boolean(data.isVerified ?? false),
    plan:
      typeof (data as { plan?: unknown }).plan === "string"
        ? String((data as { plan?: unknown }).plan)
        : undefined,
    regularHourlyPay: readPresentOptionalText(
      data,
      "regularHourlyPay",
      "regular_hourly_pay",
    ),
    trialHourlyPay: readPresentOptionalText(
      data,
      "trialHourlyPay",
      "trial_hourly_pay",
    ),
    backPayDetails: readPresentOptionalText(
      data,
      "backPayDetails",
      "back_pay_details",
    ),
    salaryPaymentMethod: readPresentOptionalText(
      data,
      "salaryPaymentMethod",
      "salary_payment_method",
    ),
    minWorkDays: readPresentOptionalText(data, "minWorkDays", "min_work_days"),
    costumeUniform: readPresentOptionalText(
      data,
      "costumeUniform",
      "costume_uniform",
    ),
    trialVisitAvailable: hasPayloadKey(
      data,
      "trialVisitAvailable",
      "trial_visit_available",
    )
      ? normalizeTrialVisitAvailableInput(
          data.trialVisitAvailable ??
            (data as { trial_visit_available?: unknown }).trial_visit_available,
        ) ?? null
      : undefined,
    trialVisitNotes: readPresentOptionalText(
      data,
      "trialVisitNotes",
      "trial_visit_notes",
    ),
    employmentType: readPresentOptionalText(
      data,
      "employmentType",
      "employment_type",
    ),
    transportationAllowance: readPresentOptionalText(
      data,
      "transportationAllowance",
      "transportation_allowance",
    ),
    workDays: readPresentOptionalText(data, "workDays", "work_days"),
    holidays: readPresentOptionalText(data, "holidays", "holidays"),
    jobDuties: readPresentOptionalText(data, "jobDuties", "job_duties"),
  };
}

export function coerceStoreImagesToArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "[]") return [];
    try {
      return coerceStoreImagesToArray(JSON.parse(trimmed));
    } catch {
      return trimmed ? [trimmed] : [];
    }
  }

  if (Array.isArray(value)) return value;

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.store_images)) return record.store_images;
    if (Array.isArray(record.storeImages)) return record.storeImages;
    if (typeof record.url === "string") return [record.url];
    if (typeof record.imageUrl === "string") return [record.imageUrl];
  }

  return [];
}

function normalizeStoreImageItem(item: unknown): string {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    const record = item as Record<string, unknown>;
    return String(record.url ?? record.imageUrl ?? record.publicUrl ?? "").trim();
  }
  return "";
}

export function parseStoreImages(value: unknown): string[] {
  return coerceStoreImagesToArray(value)
    .map((item) => normalizeStoreImageItem(item))
    .filter(Boolean);
}

export function sanitizeStoreImagesForSave(urls: string[]): string[] {
  return urls.map((url) => url.trim()).filter(Boolean);
}

function normalizeStoreImagesInput(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  return sanitizeStoreImagesForSave(parseStoreImages(value));
}

export function getDisplayStoreImages(
  job: Pick<Job, "storeImages"> & { store_images?: unknown },
): string[] {
  const fromCamel = parseStoreImages(job.storeImages);
  if (fromCamel.length > 0) return fromCamel;
  return parseStoreImages(job.store_images);
}

export function validateJobPayload(payload: JobPayload): string | null {
  if (!payload.shopName.trim()) return "店名を入力してください。";
  if (!payload.district) return "地区を選択してください。";
  if (!payload.jobType) return "職種を選択してください。";
  if (!payload.salary.trim()) return "時給を入力してください。";
  if (!payload.lineUrl.trim()) return "LINE応募URLを入力してください。";
  return null;
}

/** Draft save: allow incomplete forms (placeholders applied in payloadToRow). */
export function validateDraftJobPayload(payload: JobPayload): string | null {
  if (!payload.district) return "地区を選択してください。";
  if (!payload.jobType) return "職種を選択してください。";
  return null;
}

export function validatePublishJobPayload(
  payload: JobPayload,
  options?: { plan?: string | null },
): { field?: string; message: string } | null {
  if (!payload.shopName.trim()) {
    return { field: "shopName", message: "店名を入力してください。" };
  }
  if (!payload.district) {
    return { field: "district", message: "地区を選択してください。" };
  }
  if (!payload.jobType) {
    return { field: "jobType", message: "職種を選択してください。" };
  }

  // 未契約店舗: 店舗情報のみ必須（時給・LINE不要）
  if (isUncontractedPlan(options?.plan ?? payload.plan)) {
    return null;
  }

  if (!payload.salary.trim()) {
    return { field: "salary", message: "時給を入力してください。" };
  }
  if (!payload.lineUrl.trim()) {
    return { field: "lineUrl", message: "LINE応募URLを入力してください。" };
  }
  if (!/^https?:\/\//i.test(payload.lineUrl.trim())) {
    return {
      field: "lineUrl",
      message: "LINE応募URLは https:// から始まる形式で入力してください。",
    };
  }
  return null;
}

function normalizeCastVoiceRecord(record: Record<string, unknown>): CastVoiceEntry | null {
  const entry: CastVoiceEntry = {
    name: String(record.name ?? record.cast_name ?? "").trim(),
    age: String(record.age ?? "").trim(),
    comment: String(record.comment ?? "").trim(),
  };
  if (!entry.name && !entry.age && !entry.comment) return null;
  return entry;
}

export function coerceCastVoicesToArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "[]") return [];
    try {
      return coerceCastVoicesToArray(JSON.parse(trimmed));
    } catch {
      return [];
    }
  }

  if (Array.isArray(value)) return value;

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.cast_voices)) return record.cast_voices;
    if (Array.isArray(record.castVoices)) return record.castVoices;
    if ("name" in record || "age" in record || "comment" in record) {
      return [record];
    }
  }

  return [];
}

export function parseCastVoices(value: unknown): CastVoiceEntry[] {
  return coerceCastVoicesToArray(value)
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      return normalizeCastVoiceRecord(item as Record<string, unknown>);
    })
    .filter((entry): entry is CastVoiceEntry => entry !== null);
}

export function sanitizeCastVoicesForSave(
  entries: CastVoiceEntry[],
): CastVoiceEntry[] {
  return entries
    .map((entry) => ({
      name: entry.name.trim(),
      age: entry.age.trim(),
      comment: entry.comment.trim(),
    }))
    .filter((entry) => entry.name || entry.age || entry.comment);
}

function resolveCastVoicesFromRow(row: JobRow): CastVoiceEntry[] {
  const fromJsonColumn = parseCastVoices(row.cast_voices);
  if (fromJsonColumn.length > 0) return fromJsonColumn;

  const legacyText = row.cast_voice?.trim();
  if (!legacyText) return [];

  const fromLegacyJson = parseCastVoices(legacyText);
  if (fromLegacyJson.length > 0) return fromLegacyJson;

  return [];
}

function normalizeCastVoicesInput(value: unknown): CastVoiceEntry[] | undefined {
  if (value === undefined) return undefined;

  const entries = sanitizeCastVoicesForSave(
    coerceCastVoicesToArray(value).map((item) => {
      const record = (item ?? {}) as Record<string, unknown>;
      return {
        name: String(record.name ?? record.cast_name ?? ""),
        age: String(record.age ?? ""),
        comment: String(record.comment ?? ""),
      };
    }),
  );

  return entries;
}

export function getDisplayCastVoices(
  job: Pick<Job, "castVoices" | "castVoice"> | null | undefined,
): CastVoiceEntry[] {
  if (!job) return [];

  const fromColumn = parseCastVoices(job.castVoices);
  if (fromColumn.length > 0) return fromColumn;

  const legacy = job.castVoice?.trim();
  if (!legacy) return [];

  const fromLegacyJson = parseCastVoices(legacy);
  if (fromLegacyJson.length > 0) return fromLegacyJson;

  return [{ name: "", age: "", comment: legacy }];
}

function coerceJobFaqsToArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "[]") return [];
    try {
      return coerceJobFaqsToArray(JSON.parse(trimmed));
    } catch {
      return [];
    }
  }

  if (Array.isArray(value)) return value;

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.faqs)) return record.faqs;
    if ("question" in record || "answer" in record) return [record];
  }

  return [];
}

export function parseJobFaqs(value: unknown): JobFaqEntry[] {
  return sanitizeJobFaqsForSave(
    coerceJobFaqsToArray(value).map((item) => {
      if (!item || typeof item !== "object") {
        return { question: "", answer: "" };
      }
      const record = item as Record<string, unknown>;
      return {
        question: String(record.question ?? ""),
        answer: String(record.answer ?? ""),
      };
    }),
  );
}

export function sanitizeJobFaqsForSave(entries: JobFaqEntry[]): JobFaqEntry[] {
  return entries
    .map((entry) => ({
      question: entry.question.trim(),
      answer: entry.answer.trim(),
    }))
    .filter((entry) => entry.question && entry.answer)
    .slice(0, JOB_FAQ_MAX);
}

function normalizeJobFaqsInput(value: unknown): JobFaqEntry[] {
  return parseJobFaqs(value);
}

export function getDisplayJobFaqs(
  job: Pick<Job, "faqs"> | null | undefined,
): JobFaqEntry[] {
  if (!job) return [];
  return parseJobFaqs(job.faqs);
}

export function formatCastVoiceAge(age: string): string {
  const trimmed = age.trim();
  if (!trimmed) return "";
  return trimmed.endsWith("歳") ? trimmed : `${trimmed}歳`;
}

function normalizeLevel(value: number | undefined): number | null {
  if (!value || Number.isNaN(value)) return null;
  return Math.min(5, Math.max(1, Math.round(value)));
}

export function parseBenefits(value: string): string[] {
  return value
    .split(/[\n,、]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
