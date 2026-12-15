"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { MemberGateModal } from "@/components/MemberGateModal";
import { useUserSession } from "@/components/UserSessionProvider";
import { MEMBER_PATHS } from "@/lib/member-access";

function openChatBot() {
  window.dispatchEvent(new CustomEvent("wn:open-chat"));
}

function LineIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className="tc-art-svg"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** 職種診断：女性シルエット＋チェックリスト */
function JobDiagnosisIcon() {
  return (
    <LineIcon>
      <circle cx="15" cy="17" r="5.2" />
      <circle cx="10.9" cy="12.6" r="2.1" />
      <path d="M5.5 38c0-6.5 4.2-11 9.5-11s9.5 4.5 9.5 11" />
      <rect x="27" y="11" width="15" height="20" rx="1.6" />
      <path d="M30 16.6l1.3 1.3 2.4-2.6M36 16.6h3.2" />
      <path d="M30 22.4l1.3 1.3 2.4-2.6M36 22.4h3.2" />
      <path d="M30 27.4h9.2" opacity="0.5" />
    </LineIcon>
  );
}

/** AI相談：ナイト君キャラクター */
function NightKunIcon() {
  return (
    <Image
      src="/images/brand/night-kun.png"
      alt=""
      width={96}
      height={96}
      className="tc-art-char"
      sizes="(max-width: 767px) 3.8rem, 4.2rem"
      aria-hidden
    />
  );
}

/** 接客タイプ診断：女性シルエット＋会話＋グラス */
function SalesStyleIcon() {
  return (
    <LineIcon>
      <circle cx="15" cy="17.5" r="5.2" />
      <path d="M9.6 17.2c-.2 5 -1.4 8.6 -3.2 10.6M20.4 17.2c.2 5 1.4 8.6 3.2 10.6" />
      <path d="M5.5 39c0-6 4.2-10 9.5-10s9.5 4 9.5 10" />
      <path d="M31 10h10a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-5l-4 3.5V22h-1a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3z" />
      <path d="M32.5 16h7" />
      <path d="M33 30h7l-.6 4.2a2.9 2.9 0 0 1 -5.8 0z" />
      <path d="M36.5 37.2v3.8M34 41h5" />
    </LineIcon>
  );
}

function CardArrow() {
  return (
    <span className="tc-go" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
        <path d="M4 12h15M14 7l5 5-5 5" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** 文節の区切りでだけ改行させる */
function Phrases({ parts }: { parts: string[] }) {
  return (
    <>
      {parts.map((part, index) => (
        <span key={part}>
          {index > 0 ? <wbr /> : null}
          {part}
        </span>
      ))}
    </>
  );
}

type Petal = {
  x: number;
  y: number;
  /** 768px以上での位置（カード配置が変わるため） */
  wide?: { x?: number; y?: number };
  size: number;
  rotate: number;
  opacity: number;
  tone: 0 | 1 | 2 | 3;
  blur?: boolean;
  /** ゆっくり漂わせる（秒） */
  drift?: number;
  /** スマホでは非表示 */
  desktopOnly?: boolean;
};

const PETAL_TONES = ["#f7b8c8", "#f3a9bd", "#efc3cf", "#f9d6df"] as const;

/** 位置は % 指定。見出し周り・カードの外周・カード間に偏らせて自然に散らす */
const PETALS: Petal[] = [
  // 見出し周辺
  { x: 2, y: 2, size: 14, rotate: -28, opacity: 0.5, tone: 0, drift: 11 },
  { x: 10, y: 8, size: 8, rotate: 40, opacity: 0.42, tone: 1 },
  { x: 19, y: 1, size: 11, rotate: -50, opacity: 0.4, tone: 3, blur: true },
  { x: 30, y: 3, size: 7, rotate: 22, opacity: 0.38, tone: 2 },
  { x: 5, y: 13, size: 10, rotate: 55, opacity: 0.45, tone: 1 },
  { x: 63, y: 0, size: 22, rotate: -40, opacity: 0.32, tone: 3, blur: true },
  { x: 82, y: 0.5, size: 14, rotate: 30, opacity: 0.46, tone: 0, drift: 13 },
  { x: 91, y: 1, size: 8, rotate: -15, opacity: 0.42, tone: 2 },
  { x: 93, y: 12, size: 11, rotate: -55, opacity: 0.48, tone: 1 },
  { x: 43, y: 0.5, size: 6, rotate: 50, opacity: 0.36, tone: 1 },
  // カードの左右
  { x: 0.5, y: 24, size: 12, rotate: 60, opacity: 0.48, tone: 0, drift: 12 },
  { x: 96.5, y: 33, size: 10, rotate: -30, opacity: 0.45, tone: 1 },
  { x: -1, y: 42, size: 18, rotate: -20, opacity: 0.4, tone: 3, blur: true },
  { x: 97, y: 64, size: 13, rotate: 45, opacity: 0.46, tone: 0 },
  { x: 0, y: 72, size: 9, rotate: -45, opacity: 0.44, tone: 2 },
  { x: 96, y: 84, size: 16, rotate: 20, opacity: 0.42, tone: 1, drift: 14 },
  // 上段と下段の間
  { x: 22, y: 50, wide: { y: 58 }, size: 9, rotate: -60, opacity: 0.5, tone: 0 },
  { x: 46, y: 51, wide: { y: 59 }, size: 7, rotate: 35, opacity: 0.45, tone: 1, drift: 10 },
  { x: 74, y: 50, wide: { y: 58 }, size: 10, rotate: 55, opacity: 0.48, tone: 3 },
  { x: 48.6, y: 70, wide: { y: 78 }, size: 8, rotate: 10, opacity: 0.45, tone: 0 },
  // 左下・右下
  { x: 7, y: 95, size: 12, rotate: -35, opacity: 0.48, tone: 1 },
  { x: 29, y: 96.5, size: 7, rotate: 30, opacity: 0.4, tone: 2 },
  { x: 43, y: 96, size: 20, rotate: 15, opacity: 0.3, tone: 3, blur: true },
  { x: 63, y: 95.5, size: 10, rotate: -50, opacity: 0.45, tone: 0 },
  { x: 86, y: 96, size: 8, rotate: 40, opacity: 0.42, tone: 2 },
  // PCのみ：カード外側の余白
  { x: 4, y: 30, size: 20, rotate: -25, opacity: 0.36, tone: 0, blur: true, desktopOnly: true },
  { x: 9, y: 45, size: 9, rotate: 40, opacity: 0.46, tone: 1, desktopOnly: true },
  { x: 12, y: 62, size: 14, rotate: -55, opacity: 0.44, tone: 3, drift: 12, desktopOnly: true },
  { x: 5, y: 80, size: 8, rotate: 15, opacity: 0.42, tone: 2, desktopOnly: true },
  { x: 11, y: 88, size: 24, rotate: 35, opacity: 0.3, tone: 0, blur: true, desktopOnly: true },
  { x: 13, y: 20, size: 7, rotate: -10, opacity: 0.42, tone: 1, desktopOnly: true },
  { x: 88, y: 22, size: 12, rotate: 50, opacity: 0.46, tone: 0, desktopOnly: true },
  { x: 92, y: 42, size: 7, rotate: -40, opacity: 0.42, tone: 3, desktopOnly: true },
  { x: 86, y: 55, size: 18, rotate: 20, opacity: 0.4, tone: 1, drift: 13, desktopOnly: true },
  { x: 93, y: 72, size: 9, rotate: -60, opacity: 0.46, tone: 0, desktopOnly: true },
  { x: 89, y: 88, size: 21, rotate: -30, opacity: 0.32, tone: 3, blur: true, desktopOnly: true },
  { x: 24, y: 10, size: 10, rotate: 30, opacity: 0.42, tone: 2, desktopOnly: true },
  { x: 74, y: 13, size: 8, rotate: -45, opacity: 0.44, tone: 1, desktopOnly: true },
  { x: 36, y: 2, size: 12, rotate: 55, opacity: 0.4, tone: 0, drift: 11, desktopOnly: true },
];

function PetalLayer() {
  return (
    <span className="tc-petals" aria-hidden>
      {PETALS.map((petal, index) => (
        <span
          key={index}
          className={`tc-petal${petal.drift ? " tc-petal--drift" : ""}${
            petal.desktopOnly ? " tc-petal--desktop" : ""
          }`}
          style={
            {
              "--tc-x": `${petal.x}%`,
              "--tc-y": `${petal.y}%`,
              "--tc-x-wide": `${petal.wide?.x ?? petal.x}%`,
              "--tc-y-wide": `${petal.wide?.y ?? petal.y}%`,
              width: `${petal.size}px`,
              height: `${Math.round(petal.size * 1.35)}px`,
              opacity: petal.opacity,
              color: PETAL_TONES[petal.tone],
              filter: petal.blur ? "blur(1px)" : undefined,
              "--tc-drift": petal.drift ? `${petal.drift}s` : undefined,
              "--tc-delay": `${-(index % 5) * 2}s`,
            } as CSSProperties
          }
        >
          <svg viewBox="0 0 20 27" style={{ transform: `rotate(${petal.rotate}deg)` }}>
            <path
              d="M10 26.5C4 22 1.2 15 2.8 9C4 4.5 7 2 9 1.6L10 4.2L11 1.6C13 2 16 4.5 17.2 9C18.8 15 16 22 10 26.5Z"
              fill="currentColor"
            />
          </svg>
        </span>
      ))}
    </span>
  );
}

type CareCardProps = {
  variant: "job" | "ai" | "style";
  wide?: boolean;
  ribbon: string;
  title: string[];
  sub: string[];
  badges: string[];
  art: ReactNode;
  onClick: () => void;
};

function CareCard({ variant, wide = false, ribbon, title, sub, badges, art, onClick }: CareCardProps) {
  const emphasizeDiagnosisTitle = variant === "job" || variant === "style";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`tc-card tc-card--${variant} ${wide ? "tc-card--wide" : "tc-card--half"}`}
    >
      <span className="tc-art">{art}</span>
      <span className="tc-body">
        <span className="tc-ribbon">{ribbon}</span>
        <span className="tc-title font-serif">
          {emphasizeDiagnosisTitle && title.length >= 2 ? (
            <>
              <span className="tc-title-lead">{title[0]}</span>
              <span className="tc-title-emphasis">{title[1]}</span>
            </>
          ) : (
            <Phrases parts={title} />
          )}
        </span>
        <span className="tc-sub">
          <Phrases parts={sub} />
        </span>
        <span className="tc-badges">
          {badges.map((badge) => (
            <span key={badge} className="tc-badge">
              {badge}
            </span>
          ))}
        </span>
      </span>
      <CardArrow />
    </button>
  );
}

export type SupportCareGate = "ai" | "diagnosis" | "salesStyle" | null;

export function useSupportCarePromo(options?: { onBeforeAction?: () => void }) {
  const router = useRouter();
  const { isLoggedIn, ready } = useUserSession();
  const [gate, setGate] = useState<SupportCareGate>(null);
  const onBeforeAction = options?.onBeforeAction;

  function handleDiagnosis() {
    onBeforeAction?.();
    if (!ready) return;
    if (isLoggedIn) {
      router.push(MEMBER_PATHS.diagnosis);
      return;
    }
    setGate("diagnosis");
  }

  function handleSalesStyleDiagnosis() {
    onBeforeAction?.();
    if (!ready) return;
    if (isLoggedIn) {
      router.push(MEMBER_PATHS.salesStyleDiagnosis);
      return;
    }
    setGate("salesStyle");
  }

  function handleAiChat() {
    onBeforeAction?.();
    if (!ready) return;
    if (isLoggedIn) {
      openChatBot();
      return;
    }
    setGate("ai");
  }

  return {
    gate,
    setGate,
    handleDiagnosis,
    handleSalesStyleDiagnosis,
    handleAiChat,
  };
}

type SupportCarePromoViewProps = {
  headingId?: string;
  className?: string;
  handleAiChat: () => void;
  handleDiagnosis: () => void;
  handleSalesStyleDiagnosis: () => void;
};

/** 既存トップと同じ診断・相談カード一式（見た目・文言はそのまま） */
export function SupportCarePromoView({
  headingId = "tc-heading",
  className = "tc-section",
  handleAiChat,
  handleDiagnosis,
  handleSalesStyleDiagnosis,
}: SupportCarePromoViewProps) {
  return (
    <section className={className} aria-labelledby={headingId}>
      <PetalLayer />
      <div className="tc-inner">
        <div className="tc-head">
          <p className="tc-eyebrow font-serif">SUPPORT</p>
          <div className="tc-heading-row">
            <span className="tc-heading-line" aria-hidden />
            <h2 id={headingId} className="tc-heading font-serif">
              迷ったら、まずは無料で診断・相談
            </h2>
            <span className="tc-heading-line" aria-hidden />
          </div>
        </div>
        <div className="tc-grid">
          <CareCard
            variant="ai"
            wide
            ribbon="初めての方へ"
            title={["不安なことを", "ナイト君に相談"]}
            sub={["夜職が初めてでも、", "気になることを", "すぐ聞ける"]}
            badges={["24時間対応", "匿名OK"]}
            art={<NightKunIcon />}
            onClick={handleAiChat}
          />
          <CareCard
            variant="job"
            ribbon="おすすめ"
            title={["あなたに合う", "職業診断"]}
            sub={["未経験でも、", "自分に合う", "働き方がわかる"]}
            badges={["無料", "1分で診断"]}
            art={<JobDiagnosisIcon />}
            onClick={handleDiagnosis}
          />
          <CareCard
            variant="style"
            ribbon="NEW"
            title={["あなたに合う", "接客タイプ診断"]}
            sub={["話し方や", "接客の強みが", "見つかる"]}
            badges={["無料", "相性チェック"]}
            art={<SalesStyleIcon />}
            onClick={handleSalesStyleDiagnosis}
          />
        </div>
      </div>
    </section>
  );
}

export function SupportCareMemberGates({
  gate,
  onClose,
}: {
  gate: SupportCareGate;
  onClose: () => void;
}) {
  return (
    <>
      <MemberGateModal
        open={gate === "ai"}
        onClose={onClose}
        title="AI相談はLINEログイン後に利用できます"
        description="LINEログインすると、相談履歴を保存しながらAIへ相談できます。"
        redirectPath={MEMBER_PATHS.consultation}
        action="consultation"
      />
      <MemberGateModal
        open={gate === "diagnosis"}
        onClose={onClose}
        title="職種診断はLINEログイン後に利用できます"
        description="診断結果を保存して、あなたに合う職種や求人をいつでも確認できます。"
        redirectPath={MEMBER_PATHS.diagnosis}
        action="diagnosis"
      />
      <MemberGateModal
        open={gate === "salesStyle"}
        onClose={onClose}
        title="営業スタイル診断はLINEログイン後に利用できます"
        description="診断結果を保存して、マイページでいつでも確認できます。"
        redirectPath={MEMBER_PATHS.salesStyleDiagnosis}
        action="diagnosis"
      />
    </>
  );
}

/**
 * CTAs between hero search and the feature intro band.
 * Reuses existing diagnosis / AI consultation entry points.
 */
export function TopSearchFollowCtas() {
  const { gate, setGate, handleAiChat, handleDiagnosis, handleSalesStyleDiagnosis } =
    useSupportCarePromo();

  return (
    <>
      <SupportCarePromoView
        handleAiChat={handleAiChat}
        handleDiagnosis={handleDiagnosis}
        handleSalesStyleDiagnosis={handleSalesStyleDiagnosis}
      />
      <SupportCareMemberGates gate={gate} onClose={() => setGate(null)} />
    </>
  );
}
