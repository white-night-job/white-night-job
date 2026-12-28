import type { DiagnosisJobType } from "@/lib/job-type-diagnosis-types";
import type { SalesStyleType } from "@/lib/sales-style-diagnosis";

export type NightKunDiagnosisComment = {
  /** 冒頭の一言。大きく太字で表示する */
  lead: string;
  text: string;
};

/** 職種診断の第1位ごとに表示するナイト君コメント。AI通信は使わない。 */
export const JOB_TYPE_NIGHT_KUN_COMMENTS: Record<
  DiagnosisJobType,
  NightKunDiagnosisComment
> = {
  ガールズバー: {
    lead: "診断結果が出たにゃ〜！！",
    text: "あなたにはガールズバーがぴったりだにゃ！自分らしく楽しく働けそうだにゃ✨",
  },
  コンカフェ: {
    lead: "診断結果が出たにゃ〜！！",
    text: "あなたにはコンカフェがぴったりだにゃ！好きな世界観で楽しく接客できそうだにゃ✨",
  },
  スナック: {
    lead: "診断結果が出たにゃ〜！！",
    text: "あなたにはスナックがぴったりだにゃ！会話と居心地の良さで輝けそうだにゃ✨",
  },
  ラウンジ: {
    lead: "診断結果が出たにゃ〜！！",
    text: "あなたにはラウンジがぴったりだにゃ！落ち着いた接客で自分らしく働けそうだにゃ✨",
  },
  クラブ: {
    lead: "診断結果が出たにゃ〜！！",
    text: "あなたにはクラブがぴったりだにゃ！フォーマルな接客で新しい世界に挑戦できそうだにゃ✨",
  },
  "キャバクラ（ニュークラブ）": {
    lead: "診断結果が出たにゃ〜！！",
    text: "あなたにはニュークラブがぴったりだにゃ！華やかさと接客力を武器にできそうだにゃ✨",
  },
};

/** 営業スタイル診断のメインタイプごとに表示するナイト君コメント。 */
export const SALES_STYLE_NIGHT_KUN_COMMENTS: Record<
  SalesStyleType,
  NightKunDiagnosisComment
> = {
  entertainer: {
    lead: "あなたの魅力を発見したにゃ〜！！",
    text: "盛り上げ上手なあなたはムードメーカーだにゃ！その明るさを武器にするにゃ✨",
  },
  healer: {
    lead: "あなたの魅力を発見したにゃ〜！！",
    text: "聞き上手なあなたは癒しの天才だにゃ！その優しさを武器にするにゃ✨",
  },
  romance: {
    lead: "あなたの魅力を発見したにゃ〜！！",
    text: "距離を縮めるのが上手なあなたは特別感の天才だにゃ！その魅力を大切にするにゃ✨",
  },
  elegant: {
    lead: "あなたの魅力を発見したにゃ〜！！",
    text: "上品で落ち着いたあなたは信頼の天才だにゃ！その品の良さを武器にするにゃ✨",
  },
  natural: {
    lead: "あなたの魅力を発見したにゃ〜！！",
    text: "飾らないあなたは自然体の天才だにゃ！その親しみやすさを武器にするにゃ✨",
  },
};
