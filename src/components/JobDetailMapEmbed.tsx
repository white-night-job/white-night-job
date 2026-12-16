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
  /** 通信エラーなど（再読み込みで回復し得る） */
  | { status: "error"; message: string }
  /** 住所から正確な位置を確定できない（誤った位置にピンを出さない） */
  | { status: "unresolved"; message: string };

const UNRESOLVED_MESSAGE =
  "地図の位置を確認中です。お手数ですが、上記の住所をご確認ください。";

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
 * 求人詳細の店舗地図（通常の Google マップ・APIキー不要）。
 * - 緯度経度指定で赤いピン1本・ズーム18
 * - 座標は国土地理院で番地まで一致を確認し、DBにキャッシュ
 * - 正確な位置を確定できない住所では、ピンを出さず確認中の案内のみ表示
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

        // 位置を確定できない住所には、住所検索ベースの地図やピンを出さない
        if (response.status === 404 || data.error === "geocode_failed") {
          setState({ status: "unresolved", message: UNRESOLVED_MESSAGE });
          return;
        }
        setState({
          status: "error",
          message: "地図の読み込みに失敗しました。",
        });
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

  return (
    <>
      <div className="jd-store-map-embed">
        {state.status === "ready" ? (
          <iframe
            title={`${shopName}の地図`}
            src={state.map.embedUrl}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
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
            {state.status === "error" ? (
              <div className="jd-store-map-fallback-actions">
                <button
                  type="button"
                  className="jd-store-map-retry"
                  onClick={() => setReloadKey((value) => value + 1)}
                >
                  再読み込み
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {state.status === "ready" || state.status === "loading" ? (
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
