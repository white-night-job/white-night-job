import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getErrorMessage } from "@/lib/api-error";
import {
  createDraftPreviewShare,
  revokeDraftPreviewShare,
} from "@/lib/job-draft-preview-share";
import type { GirlReview } from "@/types/girl-review";
import type { Job } from "@/types/job";

export const dynamic = "force-dynamic";

function isJobPayload(value: unknown): value is Job {
  if (!value || typeof value !== "object") return false;
  const job = value as Record<string, unknown>;
  return (
    typeof job.shopName === "string" &&
    typeof job.title === "string" &&
    typeof job.salary === "string" &&
    typeof job.district === "string" &&
    typeof job.jobType === "string"
  );
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ message: "ログインしてください。" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      job?: unknown;
      girlReviews?: unknown;
      jobId?: unknown;
    };

    if (!isJobPayload(body.job)) {
      return NextResponse.json(
        { message: "プレビュー内容が不正です。" },
        { status: 400 },
      );
    }

    const jobId =
      typeof body.jobId === "string" && body.jobId.trim()
        ? body.jobId.trim()
        : typeof body.job.id === "string" &&
            body.job.id &&
            !body.job.id.startsWith("preview-")
          ? body.job.id
          : null;

    const girlReviews = Array.isArray(body.girlReviews)
      ? (body.girlReviews as GirlReview[])
      : [];

    const { share, url } = await createDraftPreviewShare({
      jobId,
      shopName: body.job.shopName,
      job: {
        ...body.job,
        id: typeof body.job.id === "string" ? body.job.id : jobId ?? "preview-draft",
        lineUrl:
          typeof body.job.lineUrl === "string" ? body.job.lineUrl : "",
      },
      girlReviews,
    });

    return NextResponse.json({
      id: share.id,
      token: share.token,
      url,
      expiresAt: share.expiresAt,
      createdAt: share.createdAt,
    });
  } catch (error) {
    return NextResponse.json(
      { message: getErrorMessage(error, "共有リンクの発行に失敗しました。") },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ message: "ログインしてください。" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      shareId?: unknown;
      token?: unknown;
    };
    const shareId =
      typeof body.shareId === "string" ? body.shareId.trim() : "";
    const token = typeof body.token === "string" ? body.token.trim() : "";

    if (!shareId && !token) {
      return NextResponse.json(
        { message: "無効化するリンクを指定してください。" },
        { status: 400 },
      );
    }

    const revoked = await revokeDraftPreviewShare({
      shareId: shareId || undefined,
      token: token || undefined,
    });

    if (!revoked) {
      return NextResponse.json(
        { message: "対象の共有リンクが見つからないか、既に無効です。" },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { message: getErrorMessage(error, "共有リンクの無効化に失敗しました。") },
      { status: 500 },
    );
  }
}
