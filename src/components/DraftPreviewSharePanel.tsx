"use client";

import { useCallback, useState } from "react";
import type { GirlReview } from "@/types/girl-review";
import type { Job } from "@/types/job";

type ActiveShare = {
  id: string;
  url: string;
  expiresAt: string;
};

type DraftPreviewSharePanelProps = {
  job: Job;
  jobId?: string | null;
  girlReviews?: GirlReview[];
};

function formatExpiresAt(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function DraftPreviewSharePanel({
  job,
  jobId,
  girlReviews = [],
}: DraftPreviewSharePanelProps) {
  const [activeShare, setActiveShare] = useState<ActiveShare | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const createShare = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/jobs/preview-share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job,
          jobId: jobId || null,
          girlReviews,
        }),
      });
      const data = (await response.json()) as {
        id?: string;
        url?: string;
        expiresAt?: string;
        message?: string;
      };
      if (!response.ok || !data.id || !data.url || !data.expiresAt) {
        throw new Error(data.message ?? "共有リンクの発行に失敗しました。");
      }
      setActiveShare({
        id: data.id,
        url: data.url,
        expiresAt: data.expiresAt,
      });
      setMessage("プレビューリンクを発行しました。");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "共有リンクの発行に失敗しました。",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, girlReviews, job, jobId]);

  const copyUrl = useCallback(async () => {
    if (!activeShare?.url) return;
    try {
      await navigator.clipboard.writeText(activeShare.url);
      setMessage("URLをコピーしました。");
      setError("");
    } catch {
      setError("コピーに失敗しました。URLを手動で選択してください。");
    }
  }, [activeShare?.url]);

  const revokeShare = useCallback(async () => {
    if (!activeShare || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/jobs/preview-share", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareId: activeShare.id }),
      });
      const data = (await response.json()) as { message?: string };
      if (!response.ok) {
        throw new Error(data.message ?? "無効化に失敗しました。");
      }
      setActiveShare(null);
      setMessage("共有リンクを無効にしました。");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "無効化に失敗しました。",
      );
    } finally {
      setBusy(false);
    }
  }, [activeShare, busy]);

  return (
    <div className="mx-auto mb-3 max-w-3xl rounded-2xl border border-gold/30 bg-white/95 px-4 py-3 shadow-sm">
      <p className="text-sm font-semibold text-charcoal">店舗へのプレビュー共有</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        発行時点の下書き内容を、ログイン不要の専用URLで共有できます（有効期限7日）。その後の編集は反映されません。
      </p>

      {!activeShare ? (
        <button
          type="button"
          onClick={() => void createShare()}
          disabled={busy}
          className="mt-3 w-full rounded-full bg-gradient-to-r from-gold to-gold-dark px-4 py-2.5 text-sm font-semibold text-white shadow-gold disabled:opacity-60 sm:w-auto"
        >
          {busy ? "発行中..." : "プレビューリンクを共有"}
        </button>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="block text-xs font-medium text-muted" htmlFor="draft-preview-share-url">
            共有URL
          </label>
          <input
            id="draft-preview-share-url"
            type="text"
            readOnly
            value={activeShare.url}
            className="w-full rounded-xl border border-gold/30 bg-ivory px-3 py-2 text-xs text-charcoal sm:text-sm"
            onFocus={(event) => event.currentTarget.select()}
          />
          <p className="text-xs text-muted">
            有効期限: {formatExpiresAt(activeShare.expiresAt)}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void copyUrl()}
              disabled={busy}
              className="rounded-full border border-gold/40 px-4 py-2.5 text-sm font-semibold text-charcoal hover:bg-ivory disabled:opacity-60"
            >
              URLをコピー
            </button>
            <button
              type="button"
              onClick={() => void createShare()}
              disabled={busy}
              className="rounded-full border border-gold/40 px-4 py-2.5 text-sm font-semibold text-charcoal hover:bg-ivory disabled:opacity-60"
            >
              新しいリンクを発行
            </button>
            <button
              type="button"
              onClick={() => void revokeShare()}
              disabled={busy}
              className="rounded-full border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              リンクを無効にする
            </button>
          </div>
        </div>
      )}

      {message ? (
        <p className="mt-2 text-xs font-medium text-gold-dark">{message}</p>
      ) : null}
      {error ? (
        <p className="mt-2 text-xs font-medium text-red-600">{error}</p>
      ) : null}
    </div>
  );
}
