/**
 * プレミアム限定「求人情報全体の詳細分析」。
 *
 * 求人詳細ページのセクションごとに、登録済みの実データだけを根拠に
 * 未入力・不足・曖昧・矛盾を洗い出す。件数の上限は設けない。
 * - 登録済みの情報は不足として指摘しない
 * - 実データから判断できないことは断定しない
 * - 同じ内容は1件にまとめ、重複させない
 */
import { jobHasBenefit } from "@/data/benefits";
import { JOB_CONDITION_BENEFIT_MAP } from "@/lib/job-conditions";
import { hasRecruiterContent, parseStoreImages } from "@/lib/job-db";
import { isMapUnresolvedCached } from "@/lib/geocode-address";
import type { MainImageAssessment } from "@/lib/shop-main-image-ai";
import { JOB_FAQ_MAX, type Job } from "@/types/job";

export type PremiumAuditPriority = "high" | "medium" | "low";

export type PremiumAuditSectionKey =
  | "main_image"
  | "intro"
  | "girl_rating"
  | "gallery"
  | "salary"
  | "faq"
  | "reviews"
  | "requirements"
  | "store_info"
  | "recruiter"
  | "sns"
  | "apply";

/** 求人詳細ページのセクション。表示・集計はこの順 */
export const PREMIUM_AUDIT_SECTIONS: ReadonlyArray<{
  key: PremiumAuditSectionKey;
  label: string;
}> = [
  { key: "main_image", label: "求人画像" },
  { key: "intro", label: "紹介文・おすすめPoint" },
  { key: "girl_rating", label: "女の子からの評価" },
  { key: "gallery", label: "店舗ギャラリー" },
  { key: "salary", label: "給与形態" },
  { key: "faq", label: "よくある質問" },
  { key: "reviews", label: "口コミ" },
  { key: "requirements", label: "募集要項" },
  { key: "store_info", label: "店舗情報" },
  { key: "recruiter", label: "採用担当者紹介" },
  { key: "sns", label: "公式SNS" },
  { key: "apply", label: "応募・問い合わせ導線" },
];

/**
 * 指摘の種類（「具体的な改善内容」の優先順位に使う）
 * empty=未入力・未登録 / insufficient=登録内容が不足 / defect=明確な不備 /
 * metric=閲覧数・評価など数値に基づく指摘（登録内容そのものの不備ではない）
 */
export type PremiumAuditKind = "empty" | "insufficient" | "defect" | "metric";

export type PremiumAuditItem = {
  id: string;
  /** 改善提案カードの見出し */
  title: string;
  kind: PremiumAuditKind;
  /** 数値ベースの提案と論点が重なるかの判定用 */
  topics: string[];
  sectionKey: PremiumAuditSectionKey;
  /** 表示用の対象セクション名 */
  section: string;
  priorityLevel: PremiumAuditPriority;
  /** 現在の問題点 */
  problem: string;
  /** 具体的な改善方法 */
  improvement: string;
  /** 改善する理由 */
  reason: string;
  /** 期待できる効果 */
  effect: string;
  /** 「具体的な改善内容」(上位3件)でも同じ論点を取り上げている */
  inTopAdvice: boolean;
};

export type PremiumAuditSectionStatus = {
  key: PremiumAuditSectionKey;
  label: string;
  /** 指摘件数。0なら登録内容に不備は見つかっていない */
  itemCount: number;
};

export type PremiumSectionAudit = {
  items: PremiumAuditItem[];
  sections: PremiumAuditSectionStatus[];
  counts: { total: number; high: number; medium: number; low: number };
};

export type AuditReviewRow = {
  category: string;
  rating: number;
  comment: string | null;
  created_at: string | null;
};

type AuditInput = {
  job: Job;
  reviews: AuditReviewRow[];
  mainImage: MainImageAssessment;
  metrics: {
    impressions: number;
    detailClickRate: number;
  };
  /** 「具体的な改善内容」に出している提案ID */
  topAdviceIds: string[];
  now?: Date;
};

type DraftItem = Omit<
  PremiumAuditItem,
  "section" | "inTopAdvice" | "title" | "kind" | "topics"
> & {
  /** 上位3件の提案と同じ論点か判定するためのトピック */
  topics?: string[];
  /** 同時に「指摘あり」として数えるセクション */
  alsoSections?: PremiumAuditSectionKey[];
};

const INTRO_TARGET = 200;
const INTRO_VERY_SHORT = 80;
const DESCRIPTION_TARGET = 100;
const GALLERY_TARGET = 3;
const BENEFIT_TARGET = 5;
const FAQ_TARGET = 3;
const FAQ_ANSWER_SHORT = 20;
const REVIEW_TARGET = 5;
const REVIEW_LOW_AVG = 3.5;
const REVIEW_STALE_DAYS = 180;
const REVIEW_SHORT_AVG = 60;
const JOB_DUTIES_SHORT = 30;
const RECRUITER_MESSAGE_SHORT = 60;

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function toHalfWidth(value: string): string {
  return value
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ",");
}

/** 金額文字列から最初の数字を取り出す（"時給 3,000円〜" → 3000） */
function parseYen(value: unknown): number | null {
  const normalized = toHalfWidth(text(value)).replace(/,/g, "");
  const match = normalized.match(/\d+/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function normalizeUrl(url: string): string {
  return url.trim().split("#")[0].split("?")[0];
}

function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

function joinList(items: string[]): string {
  return items.join("・");
}

const SECTION_LABEL = new Map(
  PREMIUM_AUDIT_SECTIONS.map((section) => [section.key, section.label]),
);

const ITEM_KIND: Record<string, PremiumAuditKind> = {
  "main-image-missing": "empty",
  "main-image-quality": "defect",
  "title-short": "insufficient",
  "title-appeal": "metric",
  "intro-missing": "empty",
  "intro-short": "insufficient",
  "description-missing": "empty",
  "description-short": "insufficient",
  "intro-topics": "insufficient",
  "reviews-none": "empty",
  "reviews-legacy-only": "insufficient",
  "rating-low": "metric",
  "rating-few": "insufficient",
  "rating-balance": "insufficient",
  "reviews-short": "insufficient",
  "reviews-stale": "insufficient",
  "gallery-none": "empty",
  "gallery-few": "insufficient",
  "gallery-duplicate": "defect",
  "salary-missing": "empty",
  "salary-vague": "defect",
  "pay-both-missing": "empty",
  "trial-pay-missing": "empty",
  "regular-pay-unset": "empty",
  "back-pay": "insufficient",
  "payment-method": "empty",
  "min-work-days": "empty",
  "min-days-conflict": "defect",
  costume: "insufficient",
  "costume-conflict": "defect",
  "trial-visit-unset": "empty",
  "trial-notes": "insufficient",
  "trial-conflict": "defect",
  "faq-none": "empty",
  "faq-few": "insufficient",
  "faq-topics": "insufficient",
  "faq-short-answer": "insufficient",
  "requirements-gaps": "empty",
  "duties-short": "insufficient",
  "benefits-few": "insufficient",
  "address-missing": "empty",
  "map-unresolved": "defect",
  "address-no-number": "defect",
  "access-missing": "empty",
  "access-vague": "defect",
  "business-hours": "empty",
  "age-group": "empty",
  "store-sliders": "empty",
  "recruiter-none": "empty",
  "recruiter-partial": "insufficient",
  "recruiter-short": "insufficient",
  "sns-none": "empty",
  "line-missing": "empty",
  "line-url-format": "defect",
  "phone-format": "defect",
};

const ITEM_TITLE: Record<string, string> = {
  "main-image-missing": "求人のメイン画像を登録する",
  "main-image-quality": "トップ画像を見直す",
  "title-short": "求人タイトルを具体的にする",
  "title-appeal": "求人タイトルの訴求を見直す",
  "intro-missing": "紹介文を入力する",
  "intro-short": "紹介文を充実させる",
  "description-missing": "「どんなお店？」を入力する",
  "description-short": "「どんなお店？」を充実させる",
  "intro-topics": "紹介文に不足している説明を補う",
  "reviews-none": "女の子の口コミを登録する",
  "reviews-legacy-only": "星評価つきの口コミを登録する",
  "rating-low": "口コミの評価を改善する",
  "rating-few": "女の子の口コミを増やす",
  "rating-balance": "口コミの区分の偏りをなくす",
  "reviews-short": "口コミの内容を具体的にする",
  "reviews-stale": "最新の口コミを追加する",
  "gallery-none": "店舗ギャラリーの画像を登録する",
  "gallery-few": "店内画像を追加する",
  "gallery-duplicate": "重複した画像を差し替える",
  "salary-missing": "時給を入力する",
  "salary-vague": "時給の表記を金額で入力する",
  "pay-both-missing": "本入時給・体入時給を入力する",
  "trial-pay-missing": "体入時給を入力する",
  "regular-pay-unset": "本入時給を入力する",
  "back-pay": "各種バックの内容を入力する",
  "payment-method": "給与支払方法を入力する",
  "min-work-days": "最低勤務日数を入力する",
  "min-days-conflict": "最低勤務日数の食い違いを直す",
  costume: "衣装／制服の説明を入力する",
  "costume-conflict": "衣装の説明の食い違いを直す",
  "trial-visit-unset": "体験入店の可否を設定する",
  "trial-notes": "体験入店の条件を入力する",
  "trial-conflict": "体験入店の設定の食い違いを直す",
  "faq-none": "よくある質問を登録する",
  "faq-few": "よくある質問を増やす",
  "faq-topics": "よくある質問の話題を補う",
  "faq-short-answer": "質問の回答を具体的にする",
  "requirements-gaps": "募集要項の未入力項目を入力する",
  "duties-short": "仕事内容を具体的にする",
  "benefits-few": "待遇項目を追加する",
  "address-missing": "住所を入力する",
  "map-unresolved": "住所を正しく直して地図を表示する",
  "address-no-number": "住所に番地まで入力する",
  "access-missing": "アクセスを入力する",
  "access-vague": "アクセスを具体的にする",
  "business-hours": "営業時間を入力する",
  "age-group": "キャスト年齢を入力する",
  "store-sliders": "お店の雰囲気を設定する",
  "recruiter-none": "採用担当者の紹介を入力する",
  "recruiter-partial": "採用担当者の紹介を補う",
  "recruiter-short": "採用担当のメッセージを充実させる",
  "sns-none": "公式SNSを登録する",
  "line-missing": "LINE応募URLを登録する",
  "line-url-format": "LINE応募URLを正しく直す",
  "phone-format": "電話番号を正しく直す",
};

/** 上位3件の提案ID → 論点 */
export function adviceTopics(adviceId: string): string[] {
  if (/^main-image/.test(adviceId)) return ["main_image"];
  if (/^store-images|^photos-for-apply/.test(adviceId)) return ["gallery"];
  if (/^girl-reviews/.test(adviceId)) return ["girl_reviews"];
  if (/^salary/.test(adviceId)) return ["salary"];
  if (/^introduction|^title-image/.test(adviceId)) return ["intro"];
  if (/^benefits/.test(adviceId)) return ["benefits"];
  if (/^description/.test(adviceId)) return ["description"];
  if (/^line-/.test(adviceId)) return ["apply_line"];
  if (/^access-hours/.test(adviceId)) return ["access_hours"];
  return [];
}

export function buildPremiumSectionAudit(input: AuditInput): PremiumSectionAudit {
  const { job, reviews, mainImage, metrics } = input;
  const now = input.now ?? new Date();
  const drafts: DraftItem[] = [];
  const add = (draft: DraftItem) => drafts.push(draft);

  const benefits = [
    ...(Array.isArray(job.benefits) ? job.benefits : []),
    ...(Array.isArray(job.otherBenefits) ? job.otherBenefits : []),
  ]
    .map((item) => text(item))
    .filter(Boolean);
  const has = (benefit: string) => jobHasBenefit(benefits, benefit);

  const intro = text(job.introductionText);
  const description = text(job.descriptionText);
  const faqs = (Array.isArray(job.faqs) ? job.faqs : []).filter(
    (faq) => text(faq?.question) && text(faq?.answer),
  );
  const faqText = faqs.map((faq) => `${faq.question} ${faq.answer}`).join(" ");
  const duties = text(job.jobDuties);
  const trialNotes = text(job.trialVisitNotes);
  /** 登録済みの文章すべて。ここに書かれている論点は「不足」と指摘しない */
  const corpus = [
    text(job.title),
    intro,
    description,
    duties,
    trialNotes,
    text(job.costumeUniform),
    text(job.managerComment),
    text(job.recruiterMessage),
    faqText,
  ].join("\n");

  // ---------------------------------------------------------------
  // 求人画像
  // ---------------------------------------------------------------
  const mainImageUrl = text(job.imageUrl);
  if (!mainImageUrl) {
    add({
      id: "main-image-missing",
      sectionKey: "main_image",
      priorityLevel: "high",
      problem:
        "求人のメイン画像が未登録です。一覧・詳細ページの最初に表示される画像が無い状態です。",
      improvement:
        "店内の雰囲気が分かる写真（客席・カウンター・外観のいずれか）を1枚、横長で明るく撮影して登録してください。文字や加工を入れすぎず、スタッフや店内が自然に写っているものが適しています。",
      reason: "求職者は一覧で最初に画像を見て、詳細を開くかどうかを判断するためです。",
      effect: "一覧からの詳細クリック率の向上",
      topics: ["main_image"],
    });
  } else if (mainImage.needsHighPriorityFix && mainImage.quality !== "missing") {
    add({
      id: "main-image-quality",
      sectionKey: "main_image",
      priorityLevel: "high",
      problem: mainImage.issue,
      improvement: mainImage.action,
      reason: mainImage.reason,
      effect: mainImage.expectedEffect,
      topics: ["main_image"],
    });
  }

  const title = text(job.title);
  if (title && title.length < 10) {
    add({
      id: "title-short",
      sectionKey: "main_image",
      priorityLevel: "low",
      problem: `求人タイトルが${title.length}文字と短く、一覧で条件や特徴が伝わりにくい状態です（現在「${title}」）。`,
      improvement:
        "タイトルに、エリア・職種に加えて実際に当てはまる訴求（時給の目安、未経験歓迎、体験入店OKなど登録済みの条件）を入れてください。",
      reason: "一覧ではタイトルと画像だけで比較されるためです。",
      effect: "詳細クリック率の向上",
      topics: ["intro"],
    });
  } else if (
    title &&
    metrics.impressions >= 50 &&
    metrics.detailClickRate < 3 &&
    !/\d|未経験|歓迎|体験|体入|日払い|送迎|ノルマなし/.test(toHalfWidth(title))
  ) {
    add({
      id: "title-appeal",
      sectionKey: "main_image",
      priorityLevel: "medium",
      problem: `詳細クリック率が${metrics.detailClickRate}%と低く、求人タイトル「${title}」に時給・待遇などの具体的な訴求が含まれていません。`,
      improvement:
        "タイトル先頭付近に、登録済みの条件の中から求職者が比較しやすいもの（時給の目安、未経験歓迎、日払い、送迎など実際に当てはまるもの）を入れてください。",
      reason: "表示は十分でも、タイトルから条件が読み取れないと詳細まで進まれにくいためです。",
      effect: "詳細クリック率の向上",
      topics: ["intro"],
    });
  }

  // ---------------------------------------------------------------
  // 紹介文・おすすめPoint
  // ---------------------------------------------------------------
  if (!intro) {
    add({
      id: "intro-missing",
      sectionKey: "intro",
      priorityLevel: "high",
      problem: "紹介文が未入力です。求人詳細の最初に読まれる文章がありません。",
      improvement: `${INTRO_TARGET}文字以上を目安に、①どんな人が働いているか ②お店の雰囲気・客層 ③未経験でも始められる理由（教育・サポート） ④ノルマ・お酒の扱い の順で、実際の運用に即して書いてください。`,
      reason: "文章が無いと、働くイメージが湧かず応募の判断材料が不足するためです。",
      effect: "詳細ページでの離脱防止・応募率の向上",
      topics: ["intro"],
    });
  } else if (intro.length < INTRO_TARGET) {
    add({
      id: "intro-short",
      sectionKey: "intro",
      priorityLevel: intro.length < INTRO_VERY_SHORT ? "high" : "medium",
      problem: `紹介文が${intro.length}文字です（目安${INTRO_TARGET}文字以上）。情報量が少なく、お店の特徴が十分に伝わらない可能性があります。`,
      improvement:
        "現在の文章に、お店の雰囲気・客層・未経験者へのサポート・1日の流れのうち、まだ書かれていないものを1〜2文ずつ足してください。具体的な数字（席数、在籍人数、研修期間など）が分かれば加えると効果的です。",
      reason: "求職者は紹介文で「自分に合うか」を判断するためです。",
      effect: "詳細ページ閲覧後の応募率の向上",
      topics: ["intro"],
    });
  }

  if (!description) {
    add({
      id: "description-missing",
      sectionKey: "intro",
      priorityLevel: "medium",
      problem: "「どんなお店？」（おすすめPoint）が未入力です。",
      improvement:
        "お店の特徴を3つ程度に絞り、客層・席数や広さ・服装のルール・働き方の自由度など、他店と比べたときの強みを書いてください。",
      reason: "紹介文とは別に、お店の強みを整理して見せるセクションが空のためです。",
      effect: "他店との比較で選ばれやすくなる",
      topics: ["description"],
    });
  } else if (description.length < DESCRIPTION_TARGET) {
    add({
      id: "description-short",
      sectionKey: "intro",
      priorityLevel: "low",
      problem: `「どんなお店？」が${description.length}文字です（目安${DESCRIPTION_TARGET}文字以上）。`,
      improvement:
        "現在の内容に、客層・席数・服装・未経験者への教育体制のうち書かれていないものを追記してください。",
      reason: "短いと他店との違いが伝わらないためです。",
      effect: "お店の理解度の向上",
      topics: ["description"],
    });
  }

  if (intro || description) {
    const levelsSet = [
      job.customerPersonalityLevel,
      job.customerAgeLevel,
      job.customerRegularLevel,
    ].some((level) => typeof level === "number" && level >= 1);
    const missingTopics: Array<{ label: string; how: string }> = [];

    if (!levelsSet && !/客層|雰囲気|お客|常連|年齢層|落ち着|アットホーム|にぎやか|賑やか|静か/.test(corpus)) {
      missingTopics.push({
        label: "客層・お店の雰囲気",
        how: "来店されるお客様の年齢層・来店の傾向（常連が多い／新規が多い）・店内の雰囲気（にぎやか／落ち着いている）を一文で書く",
      });
    }
    if (
      !has("未経験者大歓迎") &&
      !/未経験|初心者|研修|教育|教え|サポート|フォロー|マンツーマン|ゼロから/.test(corpus)
    ) {
      missingTopics.push({
        label: "未経験者へのサポート",
        how: "初日の流れ、最初に教える内容、誰が教えるか（スタッフ・先輩キャスト）を書く",
      });
    }
    if (!has("ノルマなし") && !/ノルマ|ペナルティ|罰金/.test(corpus)) {
      missingTopics.push({
        label: "ノルマ・罰金の有無",
        how: "ノルマや罰金の有無を、ある場合もない場合も明記する",
      });
    }
    if (!has("お酒飲めなくてもOK") && !/お酒|アルコール|飲めなく|ソフトドリンク|ノンアル/.test(corpus)) {
      missingTopics.push({
        label: "お酒の扱い",
        how: "お酒を飲む必要があるか、飲めない場合の対応（ソフトドリンクなど）を書く",
      });
    }
    if (
      job.trialVisitAvailable === undefined &&
      !/面接|体験入店|体入|応募後|見学|流れ|返信|ご連絡/.test(corpus)
    ) {
      missingTopics.push({
        label: "応募後の流れ",
        how: "応募から面接・体験入店までの流れと、返信までの目安時間を書く",
      });
    }

    if (missingTopics.length > 0) {
      add({
        id: "intro-topics",
        sectionKey: "intro",
        priorityLevel: missingTopics.length >= 3 ? "high" : "medium",
        problem: `登録済みの紹介文・説明文・募集要項の中に、次の内容の記載が確認できません：${joinList(missingTopics.map((t) => t.label))}。`,
        improvement: missingTopics
          .map((t) => `【${t.label}】${t.how}`)
          .join(" ／ "),
        reason:
          "応募をためらう理由になりやすい不安を、応募前に解消しておくためです。",
        effect: "応募前の不安が減り、応募率が向上",
        topics: ["intro"],
      });
    }
  }

  // ---------------------------------------------------------------
  // 女の子からの評価 / 口コミ
  // ---------------------------------------------------------------
  const legacyCount = Array.isArray(job.castVoices) ? job.castVoices.length : 0;
  const ratingRows = reviews.filter((row) => Number.isFinite(Number(row.rating)));
  const total = reviews.length;
  const interview = reviews.filter((row) => row.category === "interview").length;
  const cast = reviews.filter((row) => row.category === "cast").length;
  const average =
    ratingRows.length > 0
      ? Math.round(
          (ratingRows.reduce((sum, row) => sum + Number(row.rating), 0) /
            ratingRows.length) *
            10,
        ) / 10
      : null;

  if (total === 0 && legacyCount === 0) {
    add({
      id: "reviews-none",
      sectionKey: "girl_rating",
      alsoSections: ["reviews"],
      priorityLevel: "high",
      problem:
        "女の子の口コミが0件のため、「女の子からの評価」と「口コミ」のどちらも表示できる内容がありません。",
      improvement:
        "体験入店に来た方と在籍キャストの2区分で、まず各1〜2件の登録を目指してください。ダッシュボードの「女の子の口コミ管理」から登録でき、本文は働きやすさ・お店の雰囲気・困ったときの対応が具体的に分かる内容が有効です。",
      reason: "実際に働く女の子の声は、求人情報の中で最も信頼されやすい判断材料だからです。",
      effect: "応募前の不安解消・応募率の向上",
      topics: ["girl_reviews"],
    });
  } else if (total === 0 && legacyCount > 0) {
    add({
      id: "reviews-legacy-only",
      sectionKey: "girl_rating",
      alsoSections: ["reviews"],
      priorityLevel: "low",
      problem: `星評価つきの口コミが未登録です（旧形式の声が${legacyCount}件のみ）。「女の子からの評価」の平均評価が表示できません。`,
      improvement:
        "「女の子の口コミ管理」から、面接・体験入店／在籍キャストの区分と星評価をつけて口コミを登録してください。",
      reason: "評価点があると、一覧や詳細で信頼感が一目で伝わるためです。",
      effect: "信頼感の向上・応募率の向上",
      topics: ["girl_reviews"],
    });
  } else {
    if (
      average != null &&
      ratingRows.length >= 2 &&
      average < REVIEW_LOW_AVG
    ) {
      add({
        id: "rating-low",
        sectionKey: "girl_rating",
        priorityLevel: "high",
        problem: `口コミの平均評価が${average}（${ratingRows.length}件）で、基準の${REVIEW_LOW_AVG}を下回っています。`,
        improvement:
          "低評価の口コミ本文を確認し、指摘されている点（待機環境・ルール共有・接客対応など）を店舗側で見直してください。改善後に、在籍キャストへ口コミ投稿を案内して最新の声を増やしてください。",
        reason: "平均評価は応募の判断で重視されるためです。",
        effect: "信頼感の回復・応募率の向上",
        topics: ["girl_reviews"],
      });
    }
    if (total < REVIEW_TARGET) {
      add({
        id: "rating-few",
        sectionKey: "girl_rating",
        priorityLevel: "medium",
        problem: `口コミが${total}件です（目安${REVIEW_TARGET}件以上）。評価の信頼性が伝わりにくい件数です。`,
        improvement: `あと${REVIEW_TARGET - total}件を目標に、体験入店後の方・在籍キャストへ投稿を案内してください。投稿のお願いは、お店のLINEや面談の終わりなど、声をかけやすい場面で行うと集まりやすくなります。`,
        reason: "件数が少ないと、評価が偶然のものに見えてしまうためです。",
        effect: "評価の信頼性向上",
        topics: ["girl_reviews"],
      });
    }
    const unbalanced: string[] = [];
    if (interview < 2) unbalanced.push(`面接・体験入店${interview}件`);
    if (cast < 2) unbalanced.push(`在籍キャスト${cast}件`);
    if (unbalanced.length > 0 && total > 0) {
      add({
        id: "rating-balance",
        sectionKey: "girl_rating",
        priorityLevel: "medium",
        problem: `口コミの区分が偏っています（${joinList(unbalanced)}、全体${total}件）。`,
        improvement: unbalanced.some((u) => u.startsWith("面接"))
          ? "面接・体験入店の口コミが少ないため、体験入店後に「当日の流れ・説明の分かりやすさ」を口コミで書いてもらうよう案内してください。"
          : "在籍キャストの口コミが少ないため、実際に働いている方に「働きやすさ・お店の雰囲気」を書いてもらうよう依頼してください。",
        reason: "応募前の人は「面接時の印象」と「入店後の実態」の両方を知りたいためです。",
        effect: "応募前の不安解消",
        topics: ["girl_reviews"],
      });
    }

    // 口コミ（本文）
    const lengths = reviews
      .map((row) => text(row.comment).length)
      .filter((len) => len > 0);
    if (lengths.length >= 2) {
      const avgLen = Math.round(
        lengths.reduce((sum, len) => sum + len, 0) / lengths.length,
      );
      if (avgLen < REVIEW_SHORT_AVG) {
        add({
          id: "reviews-short",
          sectionKey: "reviews",
          priorityLevel: "low",
          problem: `口コミ本文の平均が${avgLen}文字と短く、具体的な状況が伝わりにくい状態です。`,
          improvement:
            "投稿を依頼する際に「どんな点が働きやすかったか」「入店前に不安だったこと」「実際はどうだったか」の3点を書いてもらうよう案内してください。",
          reason: "具体的なエピソードがある口コミほど、応募の後押しになるためです。",
          effect: "口コミの説得力の向上",
        });
      }
    }
    const newest = reviews
      .map((row) => (row.created_at ? new Date(row.created_at) : null))
      .filter((d): d is Date => d != null && !Number.isNaN(d.getTime()))
      .sort((a, b) => b.getTime() - a.getTime())[0];
    if (newest) {
      const age = daysBetween(newest, now);
      if (age >= REVIEW_STALE_DAYS) {
        add({
          id: "reviews-stale",
          sectionKey: "reviews",
          priorityLevel: "medium",
          problem: `最新の口コミの投稿から約${age}日が経過しています。現在のお店の様子が伝わりにくい可能性があります。`,
          improvement:
            "最近入店・体験入店した方に、直近の様子を口コミとして追加してもらってください。",
          reason: "古い口コミだけだと、今の環境と合っているか判断しにくいためです。",
          effect: "情報の鮮度向上・信頼感の向上",
        });
      }
    }
  }

  // ---------------------------------------------------------------
  // 店舗ギャラリー
  // ---------------------------------------------------------------
  const gallery = parseStoreImages(job.storeImages);
  if (gallery.length === 0) {
    add({
      id: "gallery-none",
      sectionKey: "gallery",
      priorityLevel: "high",
      problem: "店舗ギャラリー（店内画像）が0枚です。",
      improvement: `最低${GALLERY_TARGET}枚、できれば5枚以上を登録してください。①外観・入口 ②店内全景 ③カウンター・客席 ④キャスト用の控室・更衣室 ⑤衣装やドレスコードの例、のように「働く側が気になる場所」を中心に撮影してください。`,
      reason: "文章だけでは店内の雰囲気や清潔感が伝わらず、応募をためらう要因になるためです。",
      effect: "詳細ページの滞在・応募率の向上",
      topics: ["gallery"],
    });
  } else if (gallery.length < GALLERY_TARGET) {
    add({
      id: "gallery-few",
      sectionKey: "gallery",
      priorityLevel: gallery.length === 1 ? "high" : "medium",
      problem: `店舗ギャラリーが${gallery.length}枚です（目安${GALLERY_TARGET}枚以上）。`,
      improvement: `あと${GALLERY_TARGET - gallery.length}枚以上を追加してください。まだ無ければ、キャスト用の控室・更衣室、カウンター席、外観の順に撮影すると、働く側が知りたい情報を補えます。`,
      reason: "写真が少ないと、お店の様子が十分に伝わらないためです。",
      effect: "雰囲気の伝達・応募率の向上",
      topics: ["gallery"],
    });
  }
  const seen = new Set<string>();
  let duplicateCount = 0;
  const mainKey = mainImageUrl ? normalizeUrl(mainImageUrl) : "";
  for (const url of gallery) {
    const key = normalizeUrl(url);
    if (seen.has(key) || (mainKey && key === mainKey)) duplicateCount += 1;
    seen.add(key);
  }
  if (duplicateCount > 0) {
    add({
      id: "gallery-duplicate",
      sectionKey: "gallery",
      priorityLevel: "medium",
      problem: `同じ画像が重複して登録されています（重複${duplicateCount}枚。メイン画像との重複を含みます）。`,
      improvement:
        "重複している画像を削除し、別の場所・別のアングルの写真に差し替えてください。",
      reason: "同じ写真が並ぶと、実際の枚数より情報量が少なく見えるためです。",
      effect: "ギャラリーの情報量の向上",
      topics: ["gallery"],
    });
  }

  // ---------------------------------------------------------------
  // 給与形態
  // ---------------------------------------------------------------
  const salary = text(job.salary);
  const regular = text(job.regularHourlyPay);
  const trial = text(job.trialHourlyPay);
  const salaryNumber = parseYen(salary);

  if (!salary) {
    add({
      id: "salary-missing",
      sectionKey: "salary",
      priorityLevel: "high",
      problem: "時給（一覧・見出し用）が未入力です。",
      improvement: "一覧に表示する時給の金額を数字で入力してください（例：2000円）。",
      reason: "給与は求人選びで最初に比較される条件だからです。",
      effect: "詳細クリック率・応募率の向上",
      topics: ["salary"],
    });
  } else if (salaryNumber == null) {
    add({
      id: "salary-vague",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem: `時給（一覧・見出し用）が「${salary}」で、金額が読み取れません。`,
      improvement:
        "金額を数字で入力してください。幅がある場合は、最も多い想定額を記載し、詳細は本入時給・体入時給の欄で補ってください。",
      reason: "金額が分からないと、他店との比較対象から外れやすいためです。",
      effect: "詳細クリック率の向上",
      topics: ["salary"],
    });
  }

  if (!regular && !trial) {
    add({
      id: "pay-both-missing",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem:
        "本入時給と体入時給のどちらも未入力のため、給与形態に時給の内訳が表示されていません。",
      improvement:
        "本入後の時給は「本入時給」に、体験入店のときの時給は「体入時給」に、それぞれ実際の金額を入力してください。",
      reason: "本入後と体験入店で金額が違うことが多く、別々に知りたい人が多いためです。",
      effect: "給与の透明性向上・応募率の向上",
    });
  } else {
    if (!trial && job.trialVisitAvailable === true) {
      add({
        id: "trial-pay-missing",
        sectionKey: "salary",
        priorityLevel: "high",
        problem:
          "体験入店「可能」と登録されていますが、体入時給が未入力です。",
        improvement:
          "体験入店のときの時給（日給の場合は日給換算の目安）を、体入時給の欄に入力してください。",
        reason: "体験入店を考える人が最初に確認する金額だからです。",
        effect: "体験入店の問い合わせ・応募の増加",
      });
    }
    if (!regular) {
      add({
        id: "regular-pay-unset",
        sectionKey: "salary",
        priorityLevel: "low",
        problem: "本入時給が未入力です（体入時給のみ登録されています）。",
        improvement: "本入後の時給を、本入時給の欄に入力してください。",
        reason: "入店後の収入の目安が分からないためです。",
        effect: "給与の透明性向上",
      });
    }
  }

  // 待遇で「各種バックあり」を選んでいるのに内容が空の場合のみ指摘する
  // （バックが無い店舗に記載を求めない）
  const backDetails = text(job.backPayDetails);
  if (!backDetails && has("各種バックあり")) {
    add({
      id: "back-pay",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem:
        "待遇で「各種バックあり」を選択していますが、バックの内容（各種バック）が未入力のため、「あり」とだけ表示されています。",
      improvement:
        "バックの種類ごとに、金額または割合を書いてください（実際にあるものだけ）。",
      reason: "時給以外の収入が分からないと、他店との収入比較ができないためです。",
      effect: "給与面の疑問が減り、応募率が向上",
    });
  }

  // 給与支払方法（銀行振込・手渡しなどの受け取り方法）。
  // 日払い・週払い・月払いなどの支払時期は待遇の項目であり、別物として扱う。
  const payment = text(job.salaryPaymentMethod);
  if (!payment) {
    add({
      id: "payment-method",
      sectionKey: "salary",
      priorityLevel: "low",
      problem: "給与支払方法（銀行振込・手渡しなど）が未入力です。",
      improvement:
        "給与の受け取り方法を、銀行振込か手渡しかが分かるように入力してください。",
      reason: "受け取り方法は、応募前に確認されることの多い項目だからです。",
      effect: "応募前の不安解消",
    });
  }

  const minDays = text(job.minWorkDays);
  if (!minDays) {
    add({
      id: "min-work-days",
      sectionKey: "salary",
      priorityLevel: "low",
      problem: "最低勤務日数が未入力です。",
      improvement:
        "「週1日からOK」「週3日以上」など、最低限必要な出勤日数を入力してください。",
      reason: "学生や副業の方が、勤務できるかを判断する条件だからです。",
      effect: "条件が合う応募者の増加",
    });
  } else if (has("週1出勤OK")) {
    const required = toHalfWidth(minDays).match(/週\s*(\d)\s*(日)?\s*(以上|から)?/);
    if (required && Number(required[1]) >= 2 && required[3] !== "から") {
      add({
        id: "min-days-conflict",
        sectionKey: "salary",
        priorityLevel: "medium",
        problem: `待遇で「週1出勤OK」を選択していますが、最低勤務日数は「${minDays}」で食い違って見えます。`,
        improvement:
          "実際の運用に合わせて、最低勤務日数か待遇の「週1出勤OK」のどちらかを修正してください。",
        reason: "条件が食い違うと、応募後のミスマッチや問い合わせの増加につながるためです。",
        effect: "信頼性の向上・ミスマッチの防止",
      });
    }
  }

  // 待遇で「衣装レンタルあり」を選んでいるのに説明が空の場合のみ指摘する
  if (!text(job.costumeUniform)) {
    if (has("衣装レンタルあり")) {
      add({
        id: "costume",
        sectionKey: "salary",
        priorityLevel: "low",
        problem:
          "待遇で「衣装レンタルあり」を選択していますが、衣装／制服の説明が未入力です。",
        improvement:
          "貸与の対象（衣装・制服）、レンタル料の有無、サイズ展開を書いてください。",
        reason: "衣装代が自己負担かどうかは、収入の実感に影響するためです。",
        effect: "応募前の不安解消",
      });
    }
  } else if (
    has("衣装レンタルあり") &&
    /自前|持参|各自|自己負担/.test(text(job.costumeUniform)) &&
    !/貸与|レンタル|貸出|貸し出し/.test(text(job.costumeUniform))
  ) {
    add({
      id: "costume-conflict",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem: `待遇で「衣装レンタルあり」を選択していますが、衣装の説明は「${text(job.costumeUniform)}」で自前を示す内容になっています。`,
      improvement:
        "実際にレンタルがあるなら説明を修正し、無いなら待遇から「衣装レンタルあり」を外してください。",
      reason: "掲載内容に食い違いがあると、信頼性が下がるためです。",
      effect: "信頼性の向上",
    });
  }

  if (job.trialVisitAvailable === undefined) {
    add({
      id: "trial-visit-unset",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem: "体験入店の可否が未設定のため、給与形態に体験入店の情報が表示されていません。",
      improvement:
        "体験入店の「可能／不可」を設定してください。可能な場合は、体験入店の条件・注意事項に、当日の所要時間・持ち物・給与の支払いタイミングを書いてください。",
      reason: "「まず体験から」と考える人が多く、可否が分からないと問い合わせ前に離脱されるためです。",
      effect: "体験入店の問い合わせの増加",
    });
  } else if (job.trialVisitAvailable === true && !trialNotes) {
    add({
      id: "trial-notes",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem: "体験入店「可能」ですが、条件・注意事項が未入力です。",
      improvement:
        "体験入店の所要時間、持ち物（身分証など）、服装、当日の給与の支払いタイミングを書いてください。",
      reason: "当日の流れが分からないと、不安から申し込みをためらうためです。",
      effect: "体験入店の申込みの増加",
    });
  } else if (job.trialVisitAvailable === false && trial) {
    add({
      id: "trial-conflict",
      sectionKey: "salary",
      priorityLevel: "medium",
      problem: `体験入店は「不可」ですが、体入時給「${trial}」が登録されています。内容が食い違っています。`,
      improvement:
        "体験入店を受け付けるなら「可能」に変更し、受け付けないなら体入時給を空にしてください。",
      reason: "どちらが正しいか分からず、問い合わせが増えたり信頼性が下がったりするためです。",
      effect: "信頼性の向上",
    });
  }

  // 時給の金額そのものの大小は、店舗の方針なので改善対象にしない
  // （未入力・金額が読み取れない表記のみ指摘する）

  // ---------------------------------------------------------------
  // よくある質問
  // ---------------------------------------------------------------
  const faqTopics: Array<{ label: string; re: RegExp; question: string }> = [
    {
      label: "体験入店・面接の流れ",
      re: /体験|体入|面接|見学/,
      question: "体験入店・面接はどんな流れですか？",
    },
    {
      label: "給与の支払い",
      re: /日払|給料|給与|支払|振込|手渡/,
      question: "給料はいつ、どのように受け取れますか？",
    },
    {
      label: "ノルマ・罰金",
      re: /ノルマ|罰金|ペナルティ/,
      question: "ノルマや罰金はありますか？",
    },
    {
      label: "未経験・お酒",
      re: /未経験|初心者|お酒|アルコール|飲めな/,
      question: "未経験でも、お酒が飲めなくても働けますか？",
    },
    {
      label: "服装・衣装",
      re: /服装|衣装|制服|ドレス|私服/,
      question: "服装や衣装はどうなりますか？",
    },
    {
      label: "帰宅方法",
      re: /送迎|終電|タクシー|帰り|帰宅/,
      question: "仕事のあとの帰り方（送迎・終電）はどうなりますか？",
    },
    {
      label: "副業・学生の勤務",
      re: /副業|Wワーク|ダブルワーク|学生|大学|週1|週\d/,
      question: "学生や副業でも働けますか？ シフトの自由度は？",
    },
  ];
  const uncovered = faqTopics.filter((topic) => !topic.re.test(faqText));
  const faqRoom = Math.max(0, JOB_FAQ_MAX - faqs.length);

  if (faqs.length === 0) {
    add({
      id: "faq-none",
      sectionKey: "faq",
      priorityLevel: "high",
      problem: "よくある質問が1件も登録されていません。",
      improvement: `まず${FAQ_TARGET}件以上を登録してください。応募前によく聞かれる内容として、「${uncovered
        .slice(0, FAQ_TARGET)
        .map((t) => t.question)
        .join("」「")}」などがあります。回答は実際の運用に合わせて具体的に書いてください。`,
      reason: "応募前の疑問を先に解消しておくと、問い合わせのハードルが下がるためです。",
      effect: "応募前の不安解消・問い合わせ数の増加",
    });
  } else {
    if (faqs.length < FAQ_TARGET && faqRoom > 0) {
      add({
        id: "faq-few",
        sectionKey: "faq",
        priorityLevel: "medium",
        problem: `よくある質問が${faqs.length}件です（目安${FAQ_TARGET}件以上）。`,
        improvement: `あと${Math.min(FAQ_TARGET - faqs.length, faqRoom)}件以上追加してください。${
          uncovered.length > 0
            ? `まだ触れていない話題：${uncovered
                .slice(0, 3)
                .map((t) => `「${t.question}」`)
                .join("")}`
            : ""
        }`,
        reason: "質問が少ないと、解消できる不安の範囲が限られるためです。",
        effect: "応募前の不安解消",
      });
    } else if (uncovered.length > 0 && faqRoom > 0) {
      const list = uncovered.slice(0, Math.min(uncovered.length, faqRoom, 4));
      add({
        id: "faq-topics",
        sectionKey: "faq",
        priorityLevel: "low",
        problem: `登録済みの質問・回答に、次の話題が含まれていません：${joinList(uncovered.map((t) => t.label))}。`,
        improvement: `追加する場合の質問例：${list
          .map((t) => `「${t.question}」`)
          .join("")}。回答は実際の運用を具体的に書いてください（登録できるのは最大${JOB_FAQ_MAX}件、あと${faqRoom}件）。`,
        reason: "応募前によく確認される話題が抜けていると、問い合わせ前に離脱されやすいためです。",
        effect: "応募前の不安解消",
      });
    }
    const shortAnswers = faqs.filter(
      (faq) => text(faq.answer).length < FAQ_ANSWER_SHORT,
    );
    if (shortAnswers.length > 0) {
      add({
        id: "faq-short-answer",
        sectionKey: "faq",
        priorityLevel: "low",
        problem: `回答が${FAQ_ANSWER_SHORT}文字未満と短い質問があります：${shortAnswers
          .slice(0, 3)
          .map((faq) => `「${text(faq.question)}」`)
          .join("")}${shortAnswers.length > 3 ? `ほか${shortAnswers.length - 3}件` : ""}。`,
        improvement:
          "「はい／いいえ」だけで終わらせず、条件・金額・時間・例外などの具体的な情報を1〜2文で追記してください。",
        reason: "短い回答では不安が解消されず、結局問い合わせが必要になるためです。",
        effect: "疑問の自己解決・応募率の向上",
      });
    }
  }

  // ---------------------------------------------------------------
  // 募集要項
  // ---------------------------------------------------------------
  const requirementGaps: Array<{ label: string; how: string }> = [];
  if (!text(job.employmentType)) {
    requirementGaps.push({
      label: "雇用形態",
      how: "アルバイト・業務委託など、実際の契約形態を書く",
    });
  }
  if (!(Array.isArray(job.requirements) && job.requirements.some((r) => text(r)))) {
    requirementGaps.push({
      label: "応募資格",
      how: "年齢条件（18歳以上・高校生不可など）や必要な身分証を書く",
    });
  }
  if (!text(job.transportationAllowance)) {
    requirementGaps.push({
      label: "交通費",
      how: "支給の有無、上限額、支給のタイミングを書く",
    });
  }
  if (!text(job.workDays)) {
    requirementGaps.push({
      label: "勤務日",
      how: "出勤できる曜日、週何日から、シフトの決め方を書く",
    });
  }
  if (!(text(job.workHours) || text(job.businessHours))) {
    requirementGaps.push({
      label: "勤務時間",
      how: "出勤可能な時間帯と、最短の勤務時間（例：1日3時間から）を書く",
    });
  }
  if (!text(job.holidays)) {
    requirementGaps.push({
      label: "休日",
      how: "休みの取り方（自由出勤・希望休など）、定休日があれば書く",
    });
  }
  if (!duties) {
    requirementGaps.push({
      label: "仕事内容",
      how: "接客の内容、1日の流れ、担当する業務の範囲を具体的に書く",
    });
  }
  if (requirementGaps.length > 0) {
    add({
      id: "requirements-gaps",
      sectionKey: "requirements",
      priorityLevel: requirementGaps.length >= 4 ? "high" : "medium",
      problem: `募集要項に未入力の項目があります：${joinList(requirementGaps.map((g) => g.label))}。`,
      improvement: requirementGaps.map((g) => `【${g.label}】${g.how}`).join(" ／ "),
      reason: "募集要項は応募するかどうかを最終判断するための情報で、空欄があると不安が残るためです。",
      effect: "応募判断に必要な情報がそろい、応募率が向上",
    });
  } else if (duties.length < JOB_DUTIES_SHORT) {
    add({
      id: "duties-short",
      sectionKey: "requirements",
      priorityLevel: "low",
      problem: `仕事内容が${duties.length}文字と短く、具体的な業務が分かりにくい状態です。`,
      improvement:
        "接客の内容、1日の流れ（出勤〜退勤）、担当しない業務（送迎・営業など）を具体的に書いてください。",
      reason: "仕事内容が曖昧だと、応募を迷う理由になるためです。",
      effect: "応募前の不安解消",
    });
  }

  if (benefits.length < BENEFIT_TARGET) {
    const unselected = JOB_CONDITION_BENEFIT_MAP.filter(
      (item) => !has(item.benefit),
    ).map((item) => item.label);
    add({
      id: "benefits-few",
      sectionKey: "requirements",
      priorityLevel: "medium",
      problem: `待遇として選択されている項目が${benefits.length}件です（目安${BENEFIT_TARGET}件以上）。`,
      improvement: `実際に当てはまるものを追加してください。未選択の主な項目：${unselected
        .slice(0, 6)
        .join("・")}。当てはまらないものは選ばないでください。`,
      reason: "待遇は求人比較の絞り込み条件として見られるためです。",
      effect: "応募の判断材料が増え、応募率が向上",
      topics: ["benefits"],
    });
  }

  // ---------------------------------------------------------------
  // 店舗情報
  // ---------------------------------------------------------------
  const address = text(job.address);
  const access = text(job.access);
  if (!address) {
    add({
      id: "address-missing",
      sectionKey: "store_info",
      priorityLevel: "high",
      problem: "住所が未入力のため、店舗情報に住所と地図が表示されません。",
      improvement:
        "都道府県から番地・建物名・階数まで、正式な住所を入力してください。",
      reason: "通勤できる場所かどうかは応募前に必ず確認されるためです。",
      effect: "応募前の離脱防止",
    });
  } else {
    if (isMapUnresolvedCached({
      address,
      mapPlaceId: job.mapPlaceId,
      mapGeocodedAddress: job.mapGeocodedAddress,
    })) {
      add({
        id: "map-unresolved",
        sectionKey: "store_info",
        priorityLevel: "high",
        problem: `住所「${address}」から地図上の位置を特定できておらず、地図が表示されない状態です。`,
        improvement:
          "住所に「丁目・番地・号」まで含まれているか、誤字がないかを確認し、必要なら建物名・階数も追加してください。",
        reason: "地図が出ないと、お店の場所が確認できず応募をためらわれるためです。",
        effect: "来店・面接への不安の解消",
      });
    } else if (!/\d/.test(toHalfWidth(address.replace(/[一二三四五六七八九十]/g, "1")))) {
      add({
        id: "address-no-number",
        sectionKey: "store_info",
        priorityLevel: "medium",
        problem: `住所「${address}」に番地・丁目の数字が含まれていません。正確な位置が地図に反映されない可能性があります。`,
        improvement: "番地・号・建物名・階数まで含めた住所に直してください。",
        reason: "地図の位置が不正確だと、面接当日に迷う原因になるためです。",
        effect: "来店時の迷いを防ぐ",
      });
    }
  }

  if (!access) {
    add({
      id: "access-missing",
      sectionKey: "store_info",
      priorityLevel: "medium",
      problem: "アクセスが未入力です。",
      improvement:
        "最寄り駅（または電停）名、出口、徒歩の所要時間、目印になる建物を書いてください。",
      reason: "通勤手段の確認は応募前に必ず行われるためです。",
      effect: "通いやすさの訴求・応募率の向上",
      topics: ["access_hours"],
    });
  } else if (!/駅|電停|徒歩|分|バス|出口|ビル/.test(access)) {
    add({
      id: "access-vague",
      sectionKey: "store_info",
      priorityLevel: "medium",
      problem: `アクセスの記載「${access.length > 30 ? `${access.slice(0, 30)}…` : access}」から、最寄り駅や徒歩の所要時間が読み取れません。`,
      improvement:
        "最寄り駅（または電停）名と出口、徒歩の所要時間を明記してください。",
      reason: "通えるかどうかの判断に必要な情報のためです。",
      effect: "通いやすさの訴求",
      topics: ["access_hours"],
    });
  }

  if (!text(job.businessHours)) {
    add({
      id: "business-hours",
      sectionKey: "store_info",
      priorityLevel: "medium",
      problem: "営業時間が未入力のため、店舗情報に「未設定」と表示されています。",
      improvement:
        "営業時間と定休日を入力してください（例：20:00〜翌1:00、日曜定休）。",
      reason: "働ける時間帯かどうかを判断するための基本情報だからです。",
      effect: "条件が合う応募者の増加",
      topics: ["access_hours"],
    });
  }

  if (!text(job.ageGroup)) {
    add({
      id: "age-group",
      sectionKey: "store_info",
      priorityLevel: "low",
      problem: "キャスト年齢が未入力のため、店舗情報に「未設定」と表示されています。",
      improvement:
        "在籍キャストの年齢層を、実際の在籍状況に合わせて入力してください（例：20代中心）。",
      reason: "自分と近い年齢の人が働いているかは、安心感に直結するためです。",
      effect: "応募前の不安解消",
    });
  }

  const sliderGaps = [
    ["お店の雰囲気", job.customerPersonalityLevel],
    ["お客様の年齢層", job.customerAgeLevel],
    ["来店傾向", job.customerRegularLevel],
  ]
    .filter(([, level]) => !(typeof level === "number" && level >= 1))
    .map(([label]) => String(label));
  if (sliderGaps.length > 0) {
    add({
      id: "store-sliders",
      sectionKey: "store_info",
      priorityLevel: "low",
      problem: `店舗情報の「${joinList(sliderGaps)}」が未設定で、「未設定」と表示されています。`,
      improvement:
        "実際の客層・雰囲気に合わせて、それぞれのスライダーを設定してください。",
      reason: "客層は働きやすさを判断する大切な材料のためです。",
      effect: "お店の雰囲気の伝達",
    });
  }

  // ---------------------------------------------------------------
  // 採用担当者紹介
  // ---------------------------------------------------------------
  if (!hasRecruiterContent(job)) {
    add({
      id: "recruiter-none",
      sectionKey: "recruiter",
      priorityLevel: "low",
      problem:
        "採用担当者の情報が未入力のため、「採用担当からのメッセージ」と「担当者紹介」タブが表示されていません。",
      improvement:
        "担当者の呼び名（ニックネーム可）・肩書き・顔写真（任意）・メッセージを入力してください。メッセージには、応募への歓迎の言葉と、返信の目安時間、初めての方へ伝えたいことを書いてください。",
      reason: "応募先の人が見えると、安心して連絡できるためです。",
      effect: "問い合わせへの心理的ハードルの低下",
    });
  } else {
    const gaps: string[] = [];
    const message = text(job.recruiterMessage);
    if (!message) gaps.push("メッセージ");
    if (!text(job.recruiterImage)) gaps.push("顔写真");
    if (!text(job.recruiterName)) gaps.push("名前（ニックネーム可）");
    if (!text(job.recruiterTitle)) gaps.push("肩書き");
    if (gaps.length > 0) {
      add({
        id: "recruiter-partial",
        sectionKey: "recruiter",
        priorityLevel: !message ? "medium" : "low",
        problem: `採用担当者の紹介に未入力の項目があります：${joinList(gaps)}。`,
        improvement: `${gaps
          .map((gap) =>
            gap === "メッセージ"
              ? "【メッセージ】応募への歓迎、返信の目安、初めての方への一言を書く"
              : gap === "顔写真"
                ? "【顔写真】顔出しが難しければ、後ろ姿やイラストでも可"
                : `【${gap}】入力する`,
          )
          .join(" ／ ")}`,
        reason: "担当者の人柄が伝わるほど、最初の連絡がしやすくなるためです。",
        effect: "問い合わせ数の増加",
      });
    } else if (message.length < RECRUITER_MESSAGE_SHORT) {
      add({
        id: "recruiter-short",
        sectionKey: "recruiter",
        priorityLevel: "low",
        problem: `採用担当のメッセージが${message.length}文字と短く、人柄や対応の雰囲気が伝わりにくい状態です。`,
        improvement:
          "返信までの目安時間、面接で聞かれること、不安な点は気軽に相談してほしい旨を追記してください。",
        reason: "最初の連絡のハードルを下げるためです。",
        effect: "問い合わせ数の増加",
      });
    }
  }

  // ---------------------------------------------------------------
  // 公式SNS
  // ---------------------------------------------------------------
  const snsCount = [
    job.xUrl,
    job.instagramUrl,
    job.tiktokUrl,
    job.youtubeUrl,
    job.websiteUrl,
  ].filter((value) => text(value)).length;
  if (snsCount === 0) {
    add({
      id: "sns-none",
      sectionKey: "sns",
      priorityLevel: "low",
      problem: "公式SNS・公式サイトが1つも登録されておらず、「公式SNS」が表示されていません。",
      improvement:
        "お店が運用しているInstagram・X・公式サイトなどがあれば、URLを登録してください。運用していない場合は、無理に追加する必要はありません。",
      reason: "SNSで店内の雰囲気やスタッフの様子を確認する人が多いためです。",
      effect: "お店の実在感・信頼感の向上",
    });
  }

  // ---------------------------------------------------------------
  // 応募・問い合わせ導線
  // ---------------------------------------------------------------
  const lineUrl = text(job.lineUrl);
  if (!lineUrl) {
    add({
      id: "line-missing",
      sectionKey: "apply",
      priorityLevel: "high",
      problem: "LINE応募URLが未入力のため、LINE応募ボタンが機能しません。",
      improvement:
        "LINE公式アカウントの友だち追加URLを入力し、保存後にプレビューでボタンから正しく遷移するか確認してください。",
      reason: "応募の入口が無いと、応募につながらないためです。",
      effect: "応募導線の復旧",
      topics: ["apply_line"],
    });
  } else if (!/^https?:\/\//i.test(lineUrl)) {
    add({
      id: "line-url-format",
      sectionKey: "apply",
      priorityLevel: "high",
      problem: `LINE応募URL「${lineUrl}」が「https://」で始まっておらず、ボタンが正しく動作しない可能性があります。`,
      improvement:
        "LINE公式アカウントの友だち追加URL（https://lin.ee/… など）をコピーして貼り直してください。",
      reason: "URLが正しくないと、応募ボタンを押しても先へ進めないためです。",
      effect: "応募導線の確保",
      topics: ["apply_line"],
    });
  }

  const phone = text(job.phone);
  // 電話番号は任意項目（LINE応募のみの店舗もある）ため、未入力は指摘しない
  if (phone && toHalfWidth(phone).replace(/\D/g, "").length < 10) {
    add({
      id: "phone-format",
      sectionKey: "apply",
      priorityLevel: "medium",
      problem: `電話番号「${phone}」の桁数が少なく、正しい番号でない可能性があります。`,
      improvement: "市外局番を含めた番号に直してください（例：011-xxx-xxxx）。",
      reason: "番号が誤っていると、電話応募がつながらないためです。",
      effect: "電話応募の確保",
    });
  }

  // ---------------------------------------------------------------
  // 組み立て
  // ---------------------------------------------------------------
  const topTopics = new Set(input.topAdviceIds.flatMap(adviceTopics));
  const sectionOrder = new Map(
    PREMIUM_AUDIT_SECTIONS.map((section, index) => [section.key, index]),
  );
  const priorityOrder: Record<PremiumAuditPriority, number> = {
    high: 0,
    medium: 1,
    low: 2,
  };

  const unique = new Map<string, DraftItem>();
  for (const draft of drafts) {
    if (!unique.has(draft.id)) unique.set(draft.id, draft);
  }

  const ordered = [...unique.values()]
    .map((draft, index) => ({ draft, index }))
    .sort(
      (a, b) =>
        priorityOrder[a.draft.priorityLevel] -
          priorityOrder[b.draft.priorityLevel] ||
        (sectionOrder.get(a.draft.sectionKey) ?? 0) -
          (sectionOrder.get(b.draft.sectionKey) ?? 0) ||
        a.index - b.index,
    )
    .map(({ draft }) => draft);

  const items: PremiumAuditItem[] = ordered.map((draft) => ({
    id: draft.id,
    title: ITEM_TITLE[draft.id] ?? `${SECTION_LABEL.get(draft.sectionKey) ?? ""}を見直す`,
    kind: ITEM_KIND[draft.id] ?? "insufficient",
    topics: draft.topics ?? [],
    sectionKey: draft.sectionKey,
    section: SECTION_LABEL.get(draft.sectionKey) ?? "",
    priorityLevel: draft.priorityLevel,
    problem: draft.problem,
    improvement: draft.improvement,
    reason: draft.reason,
    effect: draft.effect,
    inTopAdvice: (draft.topics ?? []).some((topic) => topTopics.has(topic)),
  }));

  const sections: PremiumAuditSectionStatus[] = PREMIUM_AUDIT_SECTIONS.map(
    (section) => ({
      key: section.key,
      label: section.label,
      itemCount: ordered.filter(
        (draft) =>
          draft.sectionKey === section.key ||
          (draft.alsoSections ?? []).includes(section.key),
      ).length,
    }),
  );

  return {
    items,
    sections,
    counts: {
      total: items.length,
      high: items.filter((item) => item.priorityLevel === "high").length,
      medium: items.filter((item) => item.priorityLevel === "medium").length,
      low: items.filter((item) => item.priorityLevel === "low").length,
    },
  };
}
