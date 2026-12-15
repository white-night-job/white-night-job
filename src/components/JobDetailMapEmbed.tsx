"use client";

import { useCallback, useEffect, useState } from "react";
import type { GeocodeResult } from "@/lib/geocode-address";

type JobDetailMapEmbedProps = {
  address: string;
  shopName: string;
  jobId?: string;
  /** サーバー側で解決済みなら初回から表示（再取得不要） */
  initialMap?: GeocodeResult | null;
  preview?: boolean;
  onPreviewNotice?: () => void;
};

type LoadState =
  | { status: "loading" }
  | { status: "ready"; map: GeocodeResult }
  | { status: "error"; message: string };

/**
 * 求人詳細の店舗地図。
 * - 保存済み座標があれば即表示
 * - なければ /api/geocode で取得し、jobId 付きなら DB にキャッシュ
 * - Google Embed API キーがあれば Google 埋め込み（ピン1本）
 * - なければ OSM 埋め込み（ピン1本）
 */
export function JobDetailMapEmbed({
  address,
  shopName,
  jobId,
  initialMap = null,
  preview = false,
  onPreviewNotice,
}: JobDetailMapEmbedProps) {
  const [state, setState] = useState<LoadState>(() =>
    initialMap &&
    typeof initialMap.lat === "number" &&
    typeof initialMap.lng === "number" &&
    initialMap.embedUrl &&
    initialMap.mapsUrl
      ? { status: "ready", map: initialMap }
      : { status: "loading" },
  );
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const trimmed = address.trim();
      if (!trimmed) {
        setState({ status: "error", message: "住所が登録されていません。" });
        return;
      }

      if (
        reloadKey === 0 &&
        initialMap &&
        typeof initialMap.lat === "number" &&
        typeof initialMap.lng === "number" &&
        initialMap.embedUrl &&
        initialMap.mapsUrl
      ) {
        setState({ status: "ready", map: initialMap });
        return;
      }

      setState({ status: "loading" });

      try {
        const params = new URLSearchParams({ address: trimmed });
        if (jobId?.trim()) params.set("jobId", jobId.trim());

        const response = await fetch(`/api/geocode?${params.toString()}`, {
          cache: "no-store",
          signal,
        });
        if (!response.ok) {
          setState({
            status: "error",
            message: "地図の位置情報を取得できませんでした。",
          });
          return;
        }
        const data = (await response.json()) as GeocodeResult;
        if (
          typeof data.lat !== "number" ||
          typeof data.lng !== "number" ||
          !data.embedUrl ||
          !data.mapsUrl
        ) {
          setState({
            status: "error",
            message: "地図の位置情報を取得できませんでした。",
          });
          return;
        }
        setState({ status: "ready", map: data });
      } catch (error) {
        if (signal?.aborted) return;
        console.error("[JobDetailMapEmbed]", error);
        setState({
          status: "error",
          message: "地図の読み込みに失敗しました。",
        });
      }
    },
    [address, jobId, initialMap, reloadKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, reloadKey]);

  const fallbackMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
  const mapsUrl =
    state.status === "ready" ? state.map.mapsUrl : fallbackMapsUrl;

  return (
    <>
      <div className="jd-store-map-embed">
        {state.status === "ready" ? (
          <iframe
            title={`${shopName}の地図`}
            src={state.map.embedUrl}
            loading="eager"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : state.status === "loading" ? (
          <div
            className="jd-store-map-embed-skeleton"
            aria-label="地図を読み込み中"
          />
        ) : (
          <div className="jd-store-map-fallback" role="alert">
            <p className="jd-store-map-fallback-text">{state.message}</p>
            <div className="jd-store-map-fallback-actions">
              <button
                type="button"
                className="jd-store-map-retry"
                onClick={() => setReloadKey((value) => value + 1)}
              >
                再読み込み
              </button>
              {preview ? (
                <button
                  type="button"
                  className="jd-store-map-link"
                  onClick={() => onPreviewNotice?.()}
                >
                  Googleマップで見る →
                </button>
              ) : (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jd-store-map-link"
                >
                  Googleマップで見る →
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {state.status !== "error" ? (
        preview ? (
          <button
            type="button"
            onClick={() => onPreviewNotice?.()}
            className="jd-store-map-link"
          >
            Googleマップで見る →
          </button>
        ) : state.status === "ready" ? (
          <a
            href={state.map.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="jd-store-map-link"
          >
            Googleマップで見る →
          </a>
        ) : (
          <span className="jd-store-map-link jd-store-map-link--pending">
            Googleマップで見る →
          </span>
        )
      ) : null}
    </>
  );
}
