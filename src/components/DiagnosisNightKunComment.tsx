import Image from "next/image";

const NIGHT_KUN_IMAGE = "/images/brand/night-kun.png";

/** 診断結果カードの直前に出す、ナイト君の短いコメント。 */
export function DiagnosisNightKunComment({ comment }: { comment: string }) {
  return (
    <aside className="diagnosis-night-comment" aria-label="ナイト君のコメント">
      <Image
        src={NIGHT_KUN_IMAGE}
        alt="ナイト君"
        width={72}
        height={72}
        className="diagnosis-night-comment-figure"
        sizes="72px"
      />
      <div className="diagnosis-night-comment-bubble">
        <p className="diagnosis-night-comment-name">ナイト君</p>
        <p className="diagnosis-night-comment-text">{comment}</p>
      </div>
    </aside>
  );
}
