/**
 * 求人詳細・編集画面の待遇カテゴリ定義。
 * 旧タグ名は BENEFIT_LEGACY_ALIASES で新タグへ正規化する（既存データ互換）。
 */
export const BENEFIT_CATEGORIES = [
  {
    title: "お給料について",
    items: [
      "日払いOK",
      "全額日払いOK",
      "最低保証給あり",
      "各種バックあり",
      "ドリンクバックあり",
      "指名バックあり",
      "同伴バックあり",
      "昇給あり",
      "罰金なし",
      "ノルマなし",
      "給与手渡しOK",
    ],
  },
  {
    title: "面接・応募",
    items: [
      "即日勤務OK",
      "体験入店OK",
      "友達と一緒に応募OK",
      "手ぶら面接OK",
      "履歴書不要",
    ],
  },
  {
    title: "働き方",
    items: [
      "未経験者大歓迎",
      "経験者優遇",
      "大学生歓迎",
      "Wワーク歓迎",
      "30歳以上も活躍中",
      "お酒飲めなくてもOK",
      "3時間以内の勤務OK",
      "週1出勤OK",
      "月1出勤OK",
      "自由シフト制",
      "時間・シフト相談OK",
      "終電上がりOK",
      "遅出勤務OK",
      "土曜日営業",
      "日曜日営業",
      "祝日営業",
      "同伴・アフターなしでもOK",
    ],
  },
  {
    title: "設備・環境",
    items: [
      "送迎あり",
      "交通費支給",
      "駅近",
      "マイカー通勤OK",
      "ロッカー完備",
      "更衣室完備",
      "顔出しなしOK",
    ],
  },
  {
    title: "身なり",
    items: [
      "衣装レンタルあり",
      "私服OK",
      "派手な髪色OK",
      "ピアスOK",
      "タトゥーOK",
      "ネイルOK",
      "アクセサリーOK",
    ],
  },
] as const;

/** 検索フィルタ用（主要なタグのサブセット） */
export const BENEFIT_SEARCH_CATEGORIES = [
  {
    title: "お給料について",
    items: ["日払いOK", "各種バックあり", "罰金なし", "ノルマなし"],
  },
  {
    title: "身なり",
    items: [
      "衣装レンタルあり",
      "私服OK",
      "派手な髪色OK",
      "ピアスOK",
      "タトゥーOK",
    ],
  },
  {
    title: "働き方・環境",
    items: [
      "未経験者大歓迎",
      "大学生歓迎",
      "経験者優遇",
      "Wワーク歓迎",
      "3時間以内の勤務OK",
      "週1出勤OK",
      "月1出勤OK",
      "日曜日営業",
      "終電上がりOK",
      "送迎あり",
      "交通費支給",
      "ロッカー完備",
      "お酒飲めなくてもOK",
      "友達と一緒に応募OK",
    ],
  },
] as const;

/** 旧タグ → 新タグ（表示・編集時に正規化） */
export const BENEFIT_LEGACY_ALIASES: Record<string, string> = {
  バックあり: "各種バックあり",
  手渡しOK: "給与手渡しOK",
  学生歓迎: "大学生歓迎",
};

const KNOWN_BENEFIT_SET = new Set<string>([
  ...BENEFIT_CATEGORIES.flatMap((category) => [...category.items]),
  ...Object.keys(BENEFIT_LEGACY_ALIASES),
]);

export function normalizeBenefitTag(benefit: string): string {
  const trimmed = benefit.trim();
  return BENEFIT_LEGACY_ALIASES[trimmed] ?? trimmed;
}

export function normalizeBenefitList(benefits: string[] | null | undefined) {
  const list = Array.isArray(benefits) ? benefits : [];
  const normalized: string[] = [];
  for (const item of list) {
    const value = normalizeBenefitTag(String(item ?? ""));
    if (!value) continue;
    if (!normalized.includes(value)) normalized.push(value);
  }
  return normalized;
}

export function jobHasBenefit(
  benefits: string[] | null | undefined,
  target: string,
) {
  const normalizedTarget = normalizeBenefitTag(target);
  const list = Array.isArray(benefits) ? benefits : [];
  return list.some((item) => normalizeBenefitTag(item) === normalizedTarget);
}

export function getBenefitCategoryGroups(benefits: string[] | null | undefined) {
  const list = normalizeBenefitList(benefits);
  return BENEFIT_CATEGORIES.map((category) => ({
    title: category.title,
    items: category.items.filter((item) => list.includes(item)),
  })).filter((category) => category.items.length > 0);
}

export function getKnownBenefits(benefits: string[] | null | undefined) {
  return normalizeBenefitList(benefits).filter((benefit) =>
    BENEFIT_CATEGORIES.some((category) =>
      (category.items as readonly string[]).includes(benefit),
    ),
  );
}

export function getUncategorizedBenefits(benefits: string[] | null | undefined) {
  const list = Array.isArray(benefits) ? benefits : [];
  return list
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .filter((benefit) => {
      const normalized = normalizeBenefitTag(benefit);
      const isKnownCanonical = BENEFIT_CATEGORIES.some((category) =>
        (category.items as readonly string[]).includes(normalized),
      );
      // 旧別名のみのデータは既知扱い（その他へ落とさない）
      if (isKnownCanonical) return false;
      if (KNOWN_BENEFIT_SET.has(benefit)) return false;
      return true;
    });
}
