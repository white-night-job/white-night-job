/** 時給入力欄(数字のみ + 固定単位)用のヘルパー */

export const HOURLY_PAY_SUFFIX_PLAIN = "円";
export const HOURLY_PAY_SUFFIX_FROM = "円〜";

const MAX_DIGITS = 7;

function toHalfWidthDigits(value: string): string {
  return value.replace(/[０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

/**
 * 保存済みの文字列(例: "2000円", "時給 3,000円〜", "¥1,500〜")から、
 * 入力欄に表示する数字だけを取り出す。数字が無ければ空文字。
 */
export function extractHourlyPayDigits(stored: string | null | undefined): string {
  if (!stored) return "";
  const normalized = toHalfWidthDigits(String(stored)).replace(/[,，、]/g, "");
  const match = normalized.match(/\d+/);
  return match ? match[0].slice(0, MAX_DIGITS) : "";
}

/** 入力値から数字以外(全角数字は半角化)を取り除く */
export function sanitizeHourlyPayInput(raw: string): string {
  return toHalfWidthDigits(raw).replace(/\D/g, "").slice(0, MAX_DIGITS);
}

/** 数字と単位から保存用の文字列を作る。未入力は空文字(単位のみは保存しない)。 */
export function buildHourlyPayValue(digits: string, suffix: string): string {
  return digits ? `${digits}${suffix}` : "";
}
