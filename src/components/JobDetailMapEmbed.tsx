"use client";

import { useEffect, useState } from "react";
import type { GeocodeResult } from "@/lib/geocode-address";

type JobDetailMapEmbedProps = {
  address: string;
  shopName: string;
  preview?: boolean;
  onPreviewNotice?: () => void;
};

/**
 * 住所を緯度経度に変換し、対象地点のみ赤いピン1本の埋め込み地図を表示する。
 * 「Googleマップで見る」も同じ座標で直接開く。
 */
export function JobDetailMapEmbed({
  address,
  shopName,
  preview = false,
  onPreviewNotice,
}: JobDetailMapEmbedProps) {
  const [map, setMap] = useState<GeocodeResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const trimmed = address.trim();
    if (!trimmed) {
      setMap(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setMap(null);

    async function load() {
      try {
        const response = await fetch(
          `/api/geocode?address=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" },
        );
        if (!response.ok) {
          if (!cancelled) {
            setMap(null);
            setLoading(false);
          }
          return;
        }
        const data = (await response.json()) as GeocodeResult;
        if (
          cancelled ||
          typeof data.lat !== "number" ||
          typeof data.lng !== "number" ||
          !data.embedUrl ||
          !data.mapsUrl
        ) {
          if (!cancelled) {
            setMap(null);
            setLoading(false);
          }
          return;
        }
        setMap(data);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setMap(null);
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [address]);

  return (
    <>
      <div className="jd-store-map-embed">
        {map ? (
          <iframe
            title={`${shopName}の地図`}
            src={map.embedUrl}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        ) : (
          <div
            className="jd-store-map-embed-skeleton"
            aria-hidden={!loading}
            aria-label={loading ? "地図を読み込み中" : "地図を表示できません"}
          />
        )}
      </div>
      {preview ? (
        <button
          type="button"
          onClick={() => onPreviewNotice?.()}
          className="jd-store-map-link"
        >
          Googleマップで見る →
        </button>
      ) : map ? (
        <a
          href={map.mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="jd-store-map-link"
        >
          Googleマップで見る →
        </a>
      ) : loading ? (
        <span className="jd-store-map-link jd-store-map-link--pending">
          Googleマップで見る →
        </span>
      ) : null}
    </>
  );
}
