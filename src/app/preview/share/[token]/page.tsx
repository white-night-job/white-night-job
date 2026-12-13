import type { Metadata } from "next";
import { SharedDraftPreviewView } from "@/components/SharedDraftPreviewView";
import { lookupDraftPreviewShare } from "@/lib/job-draft-preview-share";
import { SITE_BRAND_JA } from "@/lib/site";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ token: string }> | { token: string };
};

export const metadata: Metadata = {
  title: `下書きプレビュー｜${SITE_BRAND_JA}`,
  robots: { index: false, follow: false, nocache: true },
};

async function resolveParams(
  params: PageProps["params"],
): Promise<{ token: string }> {
  return await Promise.resolve(params);
}

function StatusMessage({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f7f4ee] px-4">
      <div className="w-full max-w-md rounded-2xl border border-gold/25 bg-white px-6 py-8 text-center shadow-sm">
        <p className="text-base font-semibold text-charcoal">{title}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
      </div>
    </div>
  );
}

export default async function DraftPreviewSharePage({ params }: PageProps) {
  const { token } = await resolveParams(params);

  let lookup;
  try {
    lookup = await lookupDraftPreviewShare(token);
  } catch {
    return (
      <StatusMessage
        title="プレビューを表示できません"
        description="しばらくしてから再度お試しください。"
      />
    );
  }

  if (lookup.status === "expired") {
    return (
      <StatusMessage
        title="このプレビューリンクは有効期限が切れています"
        description="管理者に新しい共有リンクの発行を依頼してください。"
      />
    );
  }

  if (lookup.status === "revoked") {
    return (
      <StatusMessage
        title="このプレビューリンクは無効です"
        description="管理者に新しい共有リンクの発行を依頼してください。"
      />
    );
  }

  if (lookup.status !== "ok") {
    return (
      <StatusMessage
        title="プレビューが見つかりません"
        description="URLをご確認のうえ、管理者にお問い合わせください。"
      />
    );
  }

  return (
    <SharedDraftPreviewView
      job={lookup.snapshot.job}
      girlReviews={lookup.snapshot.girlReviews}
    />
  );
}
