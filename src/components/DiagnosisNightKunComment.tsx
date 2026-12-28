import Image from "next/image";
import type { NightKunDiagnosisComment } from "@/lib/diagnosis-night-kun-comments";

const NIGHT_KUN_IMAGE = "/images/brand/night-kun.png";

/** 診断結果カードの直下に出す、ナイト君の短いコメント。 */
export function DiagnosisNightKunComment({
  comment,
}: {
  comment: NightKunDiagnosisComment;
}) {
  return (
    <aside className="diagnosis-night-comment" aria-label="ナイト君のコメント">
      <div className="diagnosis-night-comment-stage">
        <span
          className="diagnosis-night-comment-star diagnosis-night-comment-star-a"
          aria-hidden
        >
          ✦
        </span>
        <span
          className="diagnosis-night-comment-star diagnosis-night-comment-star-b"
          aria-hidden
        >
          ✧
        </span>
        <span
          className="diagnosis-night-comment-star diagnosis-night-comment-star-c"
          aria-hidden
        >
          ✦
        </span>
        <Image
          src={NIGHT_KUN_IMAGE}
          alt="ナイト君"
          width={108}
          height={108}
          className="diagnosis-night-comment-figure"
          sizes="108px"
        />
      </div>
      <div className="diagnosis-night-comment-bubble">
        <span className="diagnosis-night-comment-ribbon">ナイト君</span>
        <p className="diagnosis-night-comment-lead">{comment.lead}</p>
        <p className="diagnosis-night-comment-text">{comment.text}</p>
      </div>
    </aside>
  );
}
