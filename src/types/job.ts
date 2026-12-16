import type { ShopId } from "@/data/shops";

export const FIXED_AREA = "札幌" as const;
export type Area = typeof FIXED_AREA;

export type District = "すすきの" | "琴似" | "24条" | "手稲";

export type CastVoiceEntry = {
  name: string;
  age: string;
  comment: string;
};

export type JobFaqEntry = {
  question: string;
  answer: string;
};

/** Max FAQ items a shop can register per job. */
export const JOB_FAQ_MAX = 8;

export type JobType =
  | "ガールズバー"
  | "コンカフェ"
  | "ラウンジ"
  | "ニュークラ"
  | "クラブ"
  | "スナック";

export const JOB_TYPES: JobType[] = [
  "ガールズバー",
  "コンカフェ",
  "ラウンジ",
  "ニュークラ",
  "クラブ",
  "スナック",
];

export interface JobEntry {
  id: string;
  shopId: ShopId;
  title: string;
  area: Area;
  district: District;
  jobType: JobType;
  salary: string;
  workHours: string;
  businessHours?: string;
  ageGroup?: string;
  customerPersonalityLevel?: number;
  customerAgeLevel?: number;
  customerRegularLevel?: number;
  introductionText?: string;
  descriptionText?: string;
  castVoices?: CastVoiceEntry[];
  /** @deprecated 旧テキスト形式。cast_voices が空のときの表示用 */
  castVoice?: string;
  faqs?: JobFaqEntry[];
  requirements: string[];
  benefits: string[];
  otherBenefits?: string[];
  isVerified: boolean;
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
  postedAt: string;
}

export type ChatRecommendSettings = {
  enabled: boolean;
  priority: number;
  comment?: string;
  beginner: boolean;
  noAlcoholOk: boolean;
  shuttle: boolean;
  privacy: boolean;
  highSalary: boolean;
  relaxed: boolean;
  highEarning: boolean;
};

export interface Job {
  id: string;
  shopId?: ShopId;
  shopName: string;
  area: Area;
  district: District;
  jobType: JobType;
  title: string;
  salary: string;
  workHours: string;
  businessHours?: string;
  ageGroup?: string;
  customerPersonalityLevel?: number;
  customerAgeLevel?: number;
  customerRegularLevel?: number;
  introductionText?: string;
  descriptionText?: string;
  castVoices?: CastVoiceEntry[];
  /** @deprecated 旧テキスト形式。cast_voices が空のときの表示用 */
  castVoice?: string;
  /** 店舗が登録するよくある質問（最大8件）。未登録時は非表示 */
  faqs?: JobFaqEntry[];
  requirements: string[];
  benefits: string[];
  otherBenefits?: string[];
  isVerified: boolean;
  imageUrl?: string;
  /**
   * 女の子からの評価の集計（トップページの店舗カード用）。
   * 求人詳細の「女の子からの評価」と同じ口コミデータ（平均・件数）。
   * 一覧APIが一括で付与する。未取得の場合は undefined。
   */
  girlReviewSummary?: { average: number; count: number };
  storeImages?: string[];
  /** 本入時給（表示用）。未設定は非表示 */
  regularHourlyPay?: string;
  /** 体入時給（表示用）。未設定は非表示 */
  trialHourlyPay?: string;
  /** 各種バックの詳細テキスト */
  backPayDetails?: string;
  /** 給与支払方法 */
  salaryPaymentMethod?: string;
  /** 最低勤務日数 */
  minWorkDays?: string;
  /** 衣装／制服の説明 */
  costumeUniform?: string;
  /** 体験入店可否（undefined=未設定） */
  trialVisitAvailable?: boolean;
  /** 体験入店時の条件・注意事項 */
  trialVisitNotes?: string;
  /** 雇用形態（募集要項） */
  employmentType?: string;
  /** 交通費（募集要項） */
  transportationAllowance?: string;
  /** 勤務日（募集要項） */
  workDays?: string;
  /** 休日（募集要項） */
  holidays?: string;
  /** 仕事内容（募集要項） */
  jobDuties?: string;
  recruiterName?: string;
  recruiterTitle?: string;
  recruiterImage?: string;
  recruiterMessage?: string;
  managerComment?: string;
  phone?: string;
  address?: string;
  /** 地図キャッシュ緯度 */
  mapLat?: number;
  /** 地図キャッシュ経度 */
  mapLng?: number;
  /** Google Place ID（任意） */
  mapPlaceId?: string;
  /** 座標算出時の住所 */
  mapGeocodedAddress?: string;
  access?: string;
  xUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  youtubeUrl?: string;
  websiteUrl?: string;
  lineUrl: string;
  postedAt: string;
  createdAt?: string;
  updatedAt?: string;
  /** 店舗オープン日 (YYYY-MM-DD)。未設定なら新規オープン一覧対象外 */
  openDate?: string;
  pickupEnabled?: boolean;
  /** 表示順位: normal=通常 / priority=優先 / top=最優先 */
  listingPriority?: "normal" | "priority" | "top";
  /** 掲載プラン: uncontracted(店舗情報のみ) / light / standard / premium */
  plan?: "uncontracted" | "light" | "standard" | "premium";
  lineRecommendNotify?: boolean;
  newListingEnabled?: boolean;
  shopLoginId?: string;
  /** 管理画面のみ復号して返す。DBには暗号文のみ保存 */
  shopLoginPassword?: string;
  chatRecommend?: ChatRecommendSettings;
  /** draft=下書き / published=公開中 / paused=掲載停止 */
  listingStatus?: "draft" | "published" | "paused";
  /** 互換: listingStatus === 'published' と同義 */
  published?: boolean;
}

export interface JobFilters {
  /** Empty = all districts. Multiple values are OR within this field. */
  districts: string[];
  /** Empty = all job types. Multiple values are OR within this field. */
  jobTypes: string[];
  query?: string | null;
  minSalary?: string | null;
  benefits?: string[];
}
