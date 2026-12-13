/** チャット開始時・リセット時の質問候補 */
export const INITIAL_QUICK_REPLIES = [
  "未経験でも働ける？",
  "日払いできる？",
  "送りはある？",
  "ノルマはある？",
  "どの職種が稼げる？",
  "週1でも働ける？",
] as const;

type TopicRule = {
  keywords: string[];
  suggestions: string[];
};

/** キーワードから次の質問候補を決める（AI呼び出しなし・即時） */
const TOPIC_RULES: TopicRule[] = [
  {
    keywords: ["未経験", "初心者", "初めて", "経験"],
    suggestions: [
      "研修はある？",
      "お酒飲めなくても大丈夫？",
      "どの職種が向いてる？",
    ],
  },
  {
    keywords: ["日払い", "給料", "時給", "給与", "稼", "お金", "報酬"],
    suggestions: [
      "どの職種が稼げる？",
      "日払いできる？",
      "ノルマはある？",
    ],
  },
  {
    keywords: ["送迎", "送り", "終電", "タクシー", "帰宅"],
    suggestions: [
      "営業時間はどのくらい？",
      "週1でも働ける？",
      "日払いできる？",
    ],
  },
  {
    keywords: ["ノルマ", "罰金", "バック"],
    suggestions: [
      "身バレが心配",
      "未経験でも働ける？",
      "安心して働けるお店の見分け方は？",
    ],
  },
  {
    keywords: ["職種", "ガールズバー", "コンカフェ", "ラウンジ", "ニュークラ", "クラブ", "スナック"],
    suggestions: [
      "未経験でも働ける？",
      "お酒飲めなくても大丈夫？",
      "週1でも働ける？",
    ],
  },
  {
    keywords: ["週1", "シフト", "勤務日", "空き"],
    suggestions: [
      "営業時間はどのくらい？",
      "送りはある？",
      "日払いできる？",
    ],
  },
  {
    keywords: ["お酒", "飲めな", "ノンアル", "アルコール"],
    suggestions: [
      "未経験でも働ける？",
      "どの職種が向いてる？",
      "ノルマはある？",
    ],
  },
  {
    keywords: ["身バレ", "知り合い", "バレ"],
    suggestions: [
      "安心して働けるお店の見分け方は？",
      "未経験でも働ける？",
      "ノルマはある？",
    ],
  },
  {
    keywords: ["営業時間", "夜遅", "何時", "深夜"],
    suggestions: [
      "送りはある？",
      "週1でも働ける？",
      "日払いできる？",
    ],
  },
  {
    keywords: ["店舗", "お店", "求人", "紹介", "おすすめ"],
    suggestions: [
      "未経験でも働ける？",
      "日払いできる？",
      "送りはある？",
    ],
  },
];

const FALLBACK_SUGGESTIONS = [
  "未経験でも働ける？",
  "日払いできる？",
  "送りはある？",
  "ノルマはある？",
  "どの職種が稼げる？",
  "週1でも働ける？",
];

/**
 * 直前の質問・回答から、次に聞きそうな候補を最大3つ返す。
 * 外部APIは使わない。
 */
export function suggestFollowUpQuestions(
  userQuestion: string,
  botReply: string,
  limit = 3,
): string[] {
  const haystack = `${userQuestion}\n${botReply}`.toLowerCase();
  const asked = userQuestion.trim();
  const picked: string[] = [];

  const pushUnique = (text: string) => {
    const normalized = text.trim();
    if (!normalized) return;
    if (normalized === asked) return;
    if (picked.includes(normalized)) return;
    picked.push(normalized);
  };

  for (const rule of TOPIC_RULES) {
    const matched = rule.keywords.some((keyword) =>
      haystack.includes(keyword.toLowerCase()),
    );
    if (!matched) continue;
    for (const suggestion of rule.suggestions) {
      pushUnique(suggestion);
      if (picked.length >= limit) return picked.slice(0, limit);
    }
  }

  for (const suggestion of FALLBACK_SUGGESTIONS) {
    pushUnique(suggestion);
    if (picked.length >= limit) break;
  }

  return picked.slice(0, limit);
}
