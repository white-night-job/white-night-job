export type GeoPoint = {
  lat: number;
  lng: number;
};

export type GeocodeResult = GeoPoint & {
  embedUrl: string;
  mapsUrl: string;
  provider: "google-embed" | "osm-embed";
};

type CacheEntry = {
  point: GeoPoint | null;
  expiresAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const SUCCESS_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const FAILURE_TTL_MS = 1000 * 60 * 2;

function cacheKey(address: string): string {
  return address.trim().replace(/\s+/g, " ");
}

function toHalfWidthDigits(value: string): string {
  return value.replace(/[０-９]/g, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
  );
}

function parsePoint(latRaw: unknown, lngRaw: unknown): GeoPoint | null {
  const lat = typeof latRaw === "number" ? latRaw : Number(latRaw);
  const lng = typeof lngRaw === "number" ? lngRaw : Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/** 建物名・階数などを落とし、短い候補に絞る（本番タイムアウト回避） */
export function buildAddressCandidates(address: string): string[] {
  const raw = address.trim();
  if (!raw) return [];

  const candidates: string[] = [];
  const add = (value: string) => {
    const normalized = value.replace(/[\s　]+/g, " ").trim();
    if (!normalized) return;
    if (!candidates.includes(normalized)) candidates.push(normalized);
  };

  const half = toHalfWidthDigits(raw);
  add(half);

  const withoutFloor = half
    .replace(/(地下|[BbＢｂ])?\s*[0-9０-９]+\s*[FfＦｆ階].*$/u, "")
    .replace(/[0-9０-９]+\s*階.*$/u, "")
    .replace(/地下\s*[0-9０-９]*.*$/u, "");
  add(withoutFloor);

  const withoutBuilding = withoutFloor
    .replace(
      /[^\s　]*?(ビルディング|ビル|マンション|アパート|ハイツ|コーポ|荘|館|タワー|plaza|PLAZA).*$/iu,
      "",
    )
    .replace(/[「『"].*?[」』"]/g, "");
  add(withoutBuilding);

  const chomeOnly = withoutBuilding
    .replace(/([0-9]+丁目)[0-9].*$/u, "$1")
    .replace(/([東西南北]?[0-9]+)\s*[-－−ー‐]\s*[0-9].*$/u, "$1")
    .replace(/[0-9]+番[地目]?.*$/u, "")
    .replace(/[0-9]+号.*$/u, "");
  add(chomeOnly);

  const withPrefecture = candidates
    .filter((c) => /札幌/.test(c) && !/北海道/.test(c))
    .map((c) => `北海道${c}`);
  for (const c of withPrefecture) add(c);

  // 最大5件までに制限（Vercel タイムアウト対策）
  return candidates.slice(0, 5);
}

function getGoogleGeocodeKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_GEOCODING_API_KEY?.trim() ||
    ""
  );
}

function getGoogleEmbedKey(): string {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_EMBED_API_KEY?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    ""
  );
}

async function geocodeWithGoogle(
  address: string,
  apiKey: string,
): Promise<GeoPoint | null> {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("language", "ja");
  url.searchParams.set("region", "jp");
  url.searchParams.set("key", apiKey);

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) return null;

  const data = (await response.json()) as {
    status?: string;
    results?: Array<{ geometry?: { location?: { lat?: number; lng?: number } } }>;
  };
  if (data.status !== "OK" || !data.results?.[0]?.geometry?.location) return null;
  return parsePoint(
    data.results[0].geometry.location.lat,
    data.results[0].geometry.location.lng,
  );
}

async function geocodeWithNominatim(address: string): Promise<GeoPoint | null> {
  const query = /日本|japan/i.test(address) ? address : `${address}, 日本`;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", query);
  url.searchParams.set("countrycodes", "jp");

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "Accept-Language": "ja",
      "User-Agent":
        "WhiteNightJob/1.0 (job-detail-map; https://www.whitenightjob.jp)",
    },
    cache: "no-store",
  });
  if (!response.ok) return null;

  const data = (await response.json()) as Array<{ lat?: string; lon?: string }>;
  const first = data[0];
  if (!first) return null;
  return parsePoint(first.lat, first.lon);
}

/**
 * 住所を緯度経度へ変換する。
 * Google Geocoding API キーがあれば優先、なければ Nominatim。
 */
export async function geocodeAddress(address: string): Promise<GeoPoint | null> {
  const trimmed = address.trim();
  if (!trimmed) return null;

  const key = cacheKey(trimmed);
  const cached = memoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.point;
  }

  const googleKey = getGoogleGeocodeKey();
  const candidates = buildAddressCandidates(trimmed);
  let point: GeoPoint | null = null;

  try {
    for (const candidate of candidates) {
      if (googleKey) {
        point = await geocodeWithGoogle(candidate, googleKey);
        if (point) break;
      }
      point = await geocodeWithNominatim(candidate);
      if (point) break;
    }
  } catch {
    point = null;
  }

  memoryCache.set(key, {
    point,
    expiresAt: Date.now() + (point ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
  });
  return point;
}

/** Google マップを外部アプリ／タブで開く（座標直指定・単一地点） */
export function buildSingleMarkerMapsUrl(point: GeoPoint, zoom = 16): string {
  return `https://www.google.com/maps?q=${point.lat},${point.lng}&z=${zoom}&hl=ja`;
}

/**
 * 埋め込み用 URL。
 * - Google Maps Embed API キーがある → 公式 place 埋め込み（赤いピン1本）
 * - ない → OSM embed + marker（レガシー output=embed は空白になるため使わない）
 */
export function buildSingleMarkerEmbedUrl(point: GeoPoint, zoom = 16): {
  embedUrl: string;
  provider: GeocodeResult["provider"];
} {
  const embedKey = getGoogleEmbedKey();
  if (embedKey) {
    return {
      provider: "google-embed",
      embedUrl: `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(embedKey)}&q=${point.lat}%2C${point.lng}&zoom=${zoom}&language=ja`,
    };
  }

  // delta ≈ 駅・道路が見える縮尺（z=16 相当）
  const latDelta = 0.006;
  const lngDelta = 0.008;
  const bbox = [
    point.lng - lngDelta,
    point.lat - latDelta,
    point.lng + lngDelta,
    point.lat + latDelta,
  ].join(",");

  return {
    provider: "osm-embed",
    embedUrl: `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${point.lat},${point.lng}`)}`,
  };
}

export async function resolveJobMapUrls(
  address: string,
): Promise<GeocodeResult | null> {
  const point = await geocodeAddress(address);
  if (!point) return null;
  const { embedUrl, provider } = buildSingleMarkerEmbedUrl(point);
  return {
    ...point,
    embedUrl,
    mapsUrl: buildSingleMarkerMapsUrl(point),
    provider,
  };
}

export function getMapsConfigStatus() {
  return {
    hasGeocodeKey: Boolean(getGoogleGeocodeKey()),
    hasEmbedKey: Boolean(getGoogleEmbedKey()),
  };
}
