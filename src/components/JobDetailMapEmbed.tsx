"use client";

import { useEffect, useState } from "react";
import { buildSingleMarkerEmbedUrl, type GeoPoint } from "@/lib/geocode-address";

type JobDetailMapEmbedProps = {
  address: string;
  shopName: string;
};

/**
 * 住所を緯度経度に変換し、対象地点のみ赤いピン1本の埋め込み地図を表示する。
 * 住所テキスト検索の周辺店舗ピンは出さない。
 */
export function JobDetailMapEmbed({ address, shopName }: JobDetailMapEmbedProps) {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const trimmed = address.trim();
    if (!trimmed) {
      setEmbedUrl(null);
      setFailed(true);
      return;
    }

    setEmbedUrl(null);
    setFailed(false);

    async function load() {
      try {
        const response = await fetch(
          `/api/geocode?address=${encodeURIComponent(trimmed)}`,
        );
        if (!response.ok) {
          if (!cancelled) setFailed(true);
          return;
        }
        const data = (await response.json()) as GeoPoint;
        if (
          cancelled ||
          typeof data.lat !== "number" ||
          typeof data.lng !== "number"
        ) {
          if (!cancelled) setFailed(true);
          return;
        }
        setEmbedUrl(buildSingleMarkerEmbedUrl(data, 16));
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [address]);

  if (failed && !embedUrl) {
    return null;
  }

  return (
    <div className="jd-store-map-embed">
      {embedUrl ? (
        <iframe
          title={`${shopName}の地図`}
          src={embedUrl}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      ) : (
        <div className="jd-store-map-embed-skeleton" aria-hidden />
      )}
    </div>
  );
}
