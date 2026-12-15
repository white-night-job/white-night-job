export type GeoPoint = {
  lat: number;
  lng: number;
};

export type GeocodeResult = GeoPoint & {
  embedUrl: string;
  mapsUrl: string;
};

type CacheEntry = {
  point: GeoPoint | null;
  expiresAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const SUCCESS_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const FAILURE_TTL_MS = 1000 * 60 * 2; // 2 minutes（失敗を長く保持しない）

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

/** 建物名・階数などを段階的に落とし、ジオコーディングしやすい候補を作る */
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
  add(raw);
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

  // 札幌住所は北海道付きでも試す
  for (const candidate of [...candidates]) {
    if (/札幌/.test(candidate) && !/北海道/.test(candidate)) {
      add(`北海道${candidate}`);
    }
    if (!/日本|japan/i.test(candidate)) {
      add(`${candidate}, 日本`);
    }
  }

  return candidates;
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
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", address);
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 住所を緯度経度へ変換する。
 * GOOGLE_MAPS_API_KEY があれば Google Geocoding を優先し、なければ Nominatim。
 */
export async function geocodeAddress(address: string): Promise<GeoPoint | null> {
  const trimmed = address.trim();
  if (!trimmed) return null;

  const key = cacheKey(trimmed);
  const cached = memoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.point;
  }

  const googleKey =
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_GEOCODING_API_KEY?.trim() ||
    "";

  const candidates = buildAddressCandidates(trimmed);
  let point: GeoPoint | null = null;

  try {
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (googleKey) {
        point = await geocodeWithGoogle(candidate, googleKey);
        if (point) break;
      }
      point = await geocodeWithNominatim(candidate);
      if (point) break;
      // Nominatim 利用ポリシーに合わせ、連続リクエストを間隔空け
      if (index < candidates.length - 1) {
        await sleep(1100);
      }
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

/** 単一ピン用の Google マップ埋め込み URL */
export function buildSingleMarkerEmbedUrl(point: GeoPoint, zoom = 16): string {
  const embedKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_EMBED_API_KEY?.trim() ||
    "";
  if (embedKey) {
    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(embedKey)}&q=${point.lat}%2C${point.lng}&zoom=${zoom}&language=ja`;
  }
  // loc: を使い、座標を「検索」ではなく地点指定として扱う（周辺店舗ピンを出さない）
  return `https://maps.google.com/maps?q=loc:${point.lat},${point.lng}&hl=ja&z=${zoom}&output=embed`;
}

/** 単一地点を直接開く Google マップ URL */
export function buildSingleMarkerMapsUrl(point: GeoPoint, zoom = 16): string {
  return `https://www.google.com/maps?q=loc:${point.lat},${point.lng}&z=${zoom}&hl=ja`;
}

export async function resolveJobMapUrls(
  address: string,
): Promise<GeocodeResult | null> {
  const point = await geocodeAddress(address);
  if (!point) return null;
  return {
    ...point,
    embedUrl: buildSingleMarkerEmbedUrl(point),
    mapsUrl: buildSingleMarkerMapsUrl(point),
  };
}
