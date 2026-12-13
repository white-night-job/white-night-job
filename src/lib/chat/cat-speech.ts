/**
 * ナイト君の猫語ルールに沿って本文を整える。
 * 通常語尾の混在を減らし、文末の「。」を消す。
 */
export function applyCatSpeechStyle(text: string): string {
  let result = text.replace(/\r\n/g, "\n").trim();
  if (!result) return result;

  // 文末・文中の「。」は使わない
  result = result.replace(/。+/g, "");

  // よくある通常語尾 → 猫語（既に「にゃ」付きなら触らない）
  const replacements: Array<[RegExp, string]> = [
    [/してみてくださいね/g, "してみてにゃ"],
    [/してみてください/g, "してみてにゃ"],
    [/してくださいね/g, "してみてにゃ"],
    [/してください/g, "してみてにゃ"],
    [/教えてください/g, "教えてほしいにゃ"],
    [/聞いてください/g, "聞いてにゃ"],
    [/確認してください/g, "確認してみてにゃ"],
    [/ですよね/g, "ですにゃ"],
    [/ですよ/g, "ですにゃ"],
    [/ですね/g, "ですにゃ"],
    [/ますよ/g, "ますにゃ"],
    [/ますね/g, "ますにゃ"],
    [/ましょう/g, "ましょうにゃ"],
    [/だよ/g, "だにゃ"],
    [/だね/g, "だにゃ"],
    [/かな\?/g, "かにゃ？"],
    [/かな！/g, "かにゃ！"],
  ];

  for (const [pattern, replacement] of replacements) {
    result = result.replace(pattern, replacement);
  }

  // 文末・行末の「です」「ます」を猫語化（「ですにゃ」等は除外）
  result = result.replace(/です(?!にゃ)(?=([！!？?\s]|$))/g, "ですにゃ");
  result = result.replace(/ます(?!にゃ)(?=([！!？?\s]|$))/g, "ますにゃ");

  // くどい「にゃにゃ」を抑える
  result = result.replace(/にゃ{2,}/g, "にゃ");
  result = result.replace(/ですにゃですにゃ/g, "ですにゃ");
  result = result.replace(/ますにゃますにゃ/g, "ますにゃ");

  // 余分な空行を整理
  result = result.replace(/\n{3,}/g, "\n\n");

  return result.trim();
}
