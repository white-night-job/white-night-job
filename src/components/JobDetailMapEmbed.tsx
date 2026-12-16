"use client";

import { useCallback, useEffect, useState } from "react";
import type { GeocodeResult } from "@/lib/geocode-address";

type JobDetailMapEmbedProps = {
  address: string;
  shopName: string;
  jobId?: string;
  /** サーバー側で解決済みの Google 埋め込みなら初回から表示 */
  initialMap?: GeocodeResult | null;
  preview?: boolean;
  onPreviewNotice?: () => void;
};

type LoadState =
  | { status: "loading" }
  | { status: "ready"; map: GeocodeResult }
  | { status: "error"; message: string; mapsUrl?: string };

function isGoogleEmbedReady(map: GeocodeResult | null | undefined): map is GeocodeResult {
  return Boolean(
    map &&
      map.provider === "google-embed" &&
      typeof map.lat === "number" &&
      typeof map.lng === "number" &&
      map.embedUrl &&
      map.mapsUrl,
  );
}

/**
 * 求人詳細の店舗地図（Google Maps Embed）。
 * - 緯度経度 / Place ID で単一ピン表示（住所文字列の曖昧検索は使わない）
 * - ズーム 17 前後で道路・建物が見える縮尺
 * - OpenStreetMap は使用しない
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
    isGoogleEmbedReady(initialMap)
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

      if (reloadKey === 0 && isGoogleEmbedReady(initialMap)) {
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
        const data = (await response.json()) as Partial<GeocodeResult> & {
          error?: string;
          config?: { hasEmbedKey?: boolean; hasGeocodeKey?: boolean };
        };

        if (
          data.provider === "google-embed" &&
          typeof data.lat === "number" &&
          typeof data.lng === "number" &&
          data.embedUrl &&
          data.mapsUrl
        ) {
          setState({
            status: "ready",
            map: {
              lat: data.lat,
              lng: data.lng,
              embedUrl: data.embedUrl,
              mapsUrl: data.mapsUrl,
              provider: "google-embed",
              ...(data.placeId ? { placeId: data.placeId } : {}),
            },
          });
          return;
        }

        const mapsUrl =
          typeof data.mapsUrl === "string" && data.mapsUrl
            ? data.mapsUrl
            : typeof data.lat === "number" && typeof data.lng === "number"
              ? `https://www.google.com/maps?q=${data.lat},${data.lng}&ll=${data.lat},${data.lng}&z=17&hl=ja`
              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;

        if (data.config?.hasEmbedKey === false) {
          setState({
            status: "error",
            message:
              "Googleマップの表示設定が完了していません。管理者にお問い合わせください。",
            mapsUrl,
          });
          return;
        }

        setState({
          status: "error",
          message: "地図の位置情報を取得できませんでした。",
          mapsUrl,
        });
      } catch (error) {
        if (signal?.aborted) return;
        console.error("[JobDetailMapEmbed]", error);
        setState({
          status: "error",
          message: "地図の読み込みに失敗しました。",
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`,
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
    state.status === "ready"
      ? state.map.mapsUrl
      : state.status === "error" && state.mapsUrl
        ? state.mapsUrl
        : fallbackMapsUrl;

  return (
    <>
      <div className="jd-store-map-embed">
        {state.status === "ready" ? (
          <iframe
            title={`${shopName}の地図`}
            src={state.map.embedUrl}
            loading="eager"
            referrerPolicy="origin-when-cross-origin"
            allow="fullscreen; geolocation"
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
