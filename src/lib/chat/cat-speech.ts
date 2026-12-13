/**
 * ナイト君の猫語ルールに沿って本文を整える。
 * 文末の「。」を消し、読みやすさを保ったまま軽く猫っぽくする。
 */
export function applyCatSpeechStyle(text: string): string {
  let result = text.replace(/\r\n/g, "\n").trim();
  if (!result) return result;

  // 文末・文中の「。」は使わない（！？や改行はそのまま）
  result = result.replace(/。+/g, "");

  // くどい「にゃにゃ」の連続を抑える
  result = result.replace(/にゃ{2,}/g, "にゃ");

  // 余分な空行を整理
  result = result.replace(/\n{3,}/g, "\n\n");

  return result.trim();
}
