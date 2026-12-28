import Image from "next/image";
import type { NightKunDiagnosisComment } from "@/lib/diagnosis-night-kun-comments";

const NIGHT_KUN_IMAGE = "/images/brand/night-kun.png";

/** 診断結果カードの直前に出す、ナイト君の短いコメント。 */
export function DiagnosisNightKunComment({
  comment,
}: {
  comment: NightKunDiagnosisComment;
}) {
  return (
    <aside className="diagnosis-night-comment" aria-label="ナイト君のコメント">
      <Image
        src={NIGHT_KUN_IMAGE}
        alt="ナイト君"
        width={108}
        height={108}
        className="diagnosis-night-comment-figure"
        sizes="108px"
      />
      <div className="diagnosis-night-comment-bubble">
        <span className="diagnosis-night-comment-spark diagnosis-night-comment-spark-a" aria-hidden>
          ✦
        </span>
        <span className="diagnosis-night-comment-spark diagnosis-night-comment-spark-b" aria-hidden>
          ✧
        </span>
        <span className="diagnosis-night-comment-spark diagnosis-night-comment-spark-c" aria-hidden>
          ✦
        </span>
        <p className="diagnosis-night-comment-name">ナイト君</p>
        <p className="diagnosis-night-comment-lead">{comment.lead}</p>
        <p className="diagnosis-night-comment-text">{comment.text}</p>
      </div>
    </aside>
  );
}
