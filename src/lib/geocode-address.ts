export type GeoPoint = {
  lat: number;
  lng: number;
};

export type GeocodeResult = GeoPoint & {
  embedUrl: string;
  mapsUrl: string;
  provider: "google-embed" | "none";
  placeId?: string;
};

/** 店舗周辺の道路・建物が分かる初期ズーム（17〜18） */
export const JOB_MAP_DEFAULT_ZOOM = 18;

type CacheEntry = {
  point: GeoPoint | null;
  placeId?: string;
  expiresAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const SUCCESS_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const FAILURE_TTL_MS = 1000 * 60 * 2;

/** 北海道（札幌周辺を含む広めの範囲）。明らかに別地方の結果を弾く */
const HOKKAIDO_BOUNDS = {
  latMin: 41.2,
  latMax: 45.6,
  lngMin: 139.2,
  lngMax: 146.0,
};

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

function isInHokkaido(point: GeoPoint): boolean {
  return (
    point.lat >= HOKKAIDO_BOUNDS.latMin &&
    point.lat <= HOKKAIDO_BOUNDS.latMax &&
    point.lng >= HOKKAIDO_BOUNDS.lngMin &&
    point.lng <= HOKKAIDO_BOUNDS.lngMax
  );
}

function expectsHokkaido(address: string): boolean {
  return /北海道|札幌|すすきの|ススキノ|琴似|大通|円山|白石|豊平|清田|厚別|手稲|北広島|江別/.test(
    address,
  );
}

function acceptPoint(address: string, point: GeoPoint | null): GeoPoint | null {
  if (!point) return null;
  if (expectsHokkaido(address) && !isInHokkaido(point)) return null;
  return point;
}

/** ビル名・階数・郵便番号・略記を落とした候補を生成 */
export function buildAddressCandidates(address: string): string[] {
  const raw = address.trim();
  if (!raw) return [];

  const candidates: string[] = [];
  const add = (value: string) => {
    const normalized = value.replace(/[\s　]+/g, " ").trim();
    if (!normalized) return;
    if (!candidates.includes(normalized)) candidates.push(normalized);
  };

  let half = toHalfWidthDigits(raw)
    // 住所区切りのダッシュのみ（カタカナ長音「ー」は置換しない）
    .replace(/[−‐–—]/g, "-")
    .replace(/〒\s*\d{3}-?\d{4}/g, " ")
    .replace(/[（(].*?[）)]/g, " ")
    .replace(/旧\s*/g, " ");

  // 南4西3 / 南4条西3 → 南4条西3丁目
  half = half
    .replace(
      /([東西南北])\s*(\d+)\s*条?\s*([東西南北])\s*(\d+)\s*(?:丁目)?/g,
      "$1$2条$3$4丁目",
    )
    .replace(/([東西南北])\s*(\d+)\s*丁目/g, "$1$2丁目")
    .replace(/一条/g, "1条")
    .replace(/二条/g, "2条")
    .replace(/三条/g, "3条")
    .replace(/四条/g, "4条")
    .replace(/五条/g, "5条")
    .replace(/六条/g, "6条")
    .replace(/七条/g, "7条")
    .replace(/八条/g, "8条")
    .replace(/九条/g, "9条");

  add(half);

  // 階数・地下を除去（ビル名は残す）
  const withoutFloor = half
    .replace(/\s*(地下|[BbＢｂ])?\s*[0-9]+\s*[FfＦｆ階].*$/u, "")
    .replace(/\s*[0-9]+\s*階.*$/u, "")
    .replace(/\s*地下\s*[0-9]*.*$/u, "");
  add(withoutFloor);

  // ビル名・施設名を丁目以降から安全に除去（スペース無し連結にも対応）
  const withoutBuilding = withoutFloor
    .replace(
      /((?:丁目|番地|番|号|-)\s*[0-9-]*)\s*.*?(ビルディング|ビル|マンション|アパート|ハイツ|コーポ|館|タワー|plaza|PLAZA|SQUARE|ビルディング).*$/iu,
      "$1",
    )
    .replace(
      /(丁目)\s*[^\d].*?(ビルディング|ビル|マンション|アパート|ハイツ|コーポ|館|タワー).*$/iu,
      "$1",
    )
    .replace(
      /\s+(?:第?\s*[0-9]*\s*)?(?:[^\s]{0,20})?(ビルディング|ビル|マンション|アパート|ハイツ|コーポ|館|タワー|plaza|PLAZA|SQUARE).*$/iu,
      "",
    )
    .replace(/[「『"].*?[」』"]/g, "");
  add(withoutBuilding);

  // 番地以降を落として丁目まで
  const chomeOnly = withoutBuilding
    .replace(/([0-9]+丁目).*$/u, "$1")
    .replace(/([東西南北]?[0-9]+条[東西南北]?[0-9]+).*$/u, "$1丁目");
  add(chomeOnly);

  // 「丁目」欠落の補正（南6条西4 → 南6条西4丁目）
  for (const base of [...candidates]) {
    if (/[東西南北]\d+条[東西南北]\d+$/u.test(base) && !/丁目/.test(base)) {
      add(`${base}丁目`);
    }
  }

  const withPrefecture = candidates
    .filter((c) => /札幌/.test(c) && !/北海道/.test(c))
    .map((c) => `北海道${c}`);
  for (const c of withPrefecture) add(c);

  return candidates.slice(0, 8);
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

type GoogleGeocodeHit = {
  point: GeoPoint;
  placeId?: string;
};

async function geocodeWithGoogle(
  address: string,
  apiKey: string,
): Promise<GoogleGeocodeHit | null> {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("language", "ja");
  url.searchParams.set("region", "jp");
  url.searchParams.set("key", apiKey);
  // 北海道寄りのバイアス（結果の強制ではない）
  url.searchParams.set("bounds", "41.2,139.2|45.6,146.0");

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("[geocode] google http", response.status);
    return null;
  }

  const data = (await response.json()) as {
    status?: string;
    error_message?: string;
    results?: Array<{
      place_id?: string;
      geometry?: { location?: { lat?: number; lng?: number } };
    }>;
  };

  if (data.status && data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    console.error("[geocode] google status", {
      status: data.status,
      error_message: data.error_message,
    });
  }

  if (data.status !== "OK" || !data.results?.[0]?.geometry?.location) {
    return null;
  }

  const point = acceptPoint(
    address,
    parsePoint(
      data.results[0].geometry.location.lat,
      data.results[0].geometry.location.lng,
    ),
  );
  if (!point) return null;
  return {
    point,
    placeId: data.results[0].place_id,
  };
}

async function geocodeWithNominatim(address: string): Promise<GeoPoint | null> {
  const query = /日本|japan/i.test(address) ? address : `${address}, 日本`;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", query);
  url.searchParams.set("countrycodes", "jp");
  url.searchParams.set("addressdetails", "0");

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "Accept-Language": "ja",
      "User-Agent":
        "WhiteNightJob/1.0 (job-detail-map; https://www.whitenightjob.jp)",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("[geocode] nominatim http", response.status);
    return null;
  }

  const data = (await response.json()) as Array<{ lat?: string; lon?: string }>;
  const first = data[0];
  if (!first) return null;
  return acceptPoint(address, parsePoint(first.lat, first.lon));
}

/**
 * 国土地理院 住所検索API（キー不要・日本の住所に強い）。
 * 座標の取得のみに使用し、地図表示には使わない。
 */
async function geocodeWithGsi(address: string): Promise<GeoPoint | null> {
  const url = new URL("https://msearch.gsi.go.jp/address-search/AddressSearch");
  url.searchParams.set("q", address);

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    console.error("[geocode] gsi http", response.status);
    return null;
  }

  const data = (await response.json()) as Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: { title?: string };
  }>;
  const first = data[0];
  const coords = first?.geometry?.coordinates;
  if (!coords) return null;

  // 住所が札幌なのに別地域が返った場合は却下
  const title = first.properties?.title ?? "";
  if (/札幌/.test(address) && !/札幌/.test(title)) return null;

  return acceptPoint(address, parsePoint(coords[1], coords[0]));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type GeocodeLookupResult = {
  point: GeoPoint;
  placeId?: string;
};

/**
 * 住所を緯度経度へ変換する（座標取得のみ。地図表示は Google）。
 * 順序: Google Geocoding（キーがある場合）→ 国土地理院 → Nominatim（最終手段）。
 */
export async function geocodeAddress(
  address: string,
): Promise<GeocodeLookupResult | null> {
  const trimmed = address.trim();
  if (!trimmed) return null;

  const key = cacheKey(trimmed);
  const cached = memoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.point
      ? { point: cached.point, placeId: cached.placeId }
      : null;
  }

  const googleKey = getGoogleGeocodeKey();
  const candidates = buildAddressCandidates(trimmed);
  let hit: GeocodeLookupResult | null = null;

  try {
    for (const candidate of candidates) {
      if (googleKey) {
        const googleHit = await geocodeWithGoogle(candidate, googleKey);
        if (googleHit) {
          hit = googleHit;
          break;
        }
      }
      try {
        const gsiPoint = await geocodeWithGsi(candidate);
        if (gsiPoint) {
          hit = { point: gsiPoint };
          break;
        }
      } catch (error) {
        console.error("[geocode] gsi failed", error);
      }
    }

    if (!hit) {
      // 最終手段: Nominatim（連続リクエストは間隔を空ける）
      for (let i = 0; i < Math.min(candidates.length, 3); i += 1) {
        if (i > 0) await sleep(1100);
        const point = await geocodeWithNominatim(candidates[i]);
        if (point) {
          hit = { point };
          break;
        }
      }
    }
  } catch (error) {
    console.error("[geocode] lookup failed", error);
    hit = null;
  }

  memoryCache.set(key, {
    point: hit?.point ?? null,
    placeId: hit?.placeId,
    expiresAt: Date.now() + (hit ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
  });
  return hit;
}

/**
 * Google マップを外部アプリ／タブで開く。
 * Place ID または緯度経度を直接指定（住所文字列検索は使わない）。
 */
export function buildSingleMarkerMapsUrl(
  point: GeoPoint,
  zoom: number = JOB_MAP_DEFAULT_ZOOM,
  placeId?: string,
): string {
  if (placeId?.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${point.lat},${point.lng}`)}&query_place_id=${encodeURIComponent(placeId.trim())}`;
  }
  return `https://www.google.com/maps?q=${point.lat},${point.lng}&ll=${point.lat},${point.lng}&z=${zoom}&hl=ja`;
}

/**
 * 通常の Google マップ埋め込み（APIキー不要）。
 * 当初から正常動作していた maps.google.com の output=embed を、
 * 住所検索ではなく緯度経度指定にして赤いピンを1本だけ表示する。
 * （OpenStreetMap は使用しない）
 */
export function buildSingleMarkerEmbedUrl(
  point: GeoPoint,
  zoom: number = JOB_MAP_DEFAULT_ZOOM,
): {
  embedUrl: string;
  provider: GeocodeResult["provider"];
} {
  const coords = `${point.lat},${point.lng}`;
  return {
    provider: "google-embed",
    embedUrl: `https://maps.google.com/maps?q=${coords}&ll=${coords}&hl=ja&z=${zoom}&t=m&output=embed`,
  };
}

/** 座標が取得できない場合のみ使う、住所指定の Google 埋め込み（従来の実装） */
export function buildAddressFallbackEmbedUrl(address: string): string {
  return `https://maps.google.com/maps?q=${encodeURIComponent(address.trim())}&hl=ja&z=17&output=embed`;
}

export function buildGeocodeResultFromPoint(
  point: GeoPoint,
  placeId?: string,
): GeocodeResult {
  const { embedUrl, provider } = buildSingleMarkerEmbedUrl(
    point,
    JOB_MAP_DEFAULT_ZOOM,
  );
  return {
    ...point,
    embedUrl,
    mapsUrl: buildSingleMarkerMapsUrl(point, JOB_MAP_DEFAULT_ZOOM, placeId),
    provider,
    ...(placeId ? { placeId } : {}),
  };
}

export async function resolveJobMapUrls(
  address: string,
): Promise<GeocodeResult | null> {
  const hit = await geocodeAddress(address);
  if (!hit) return null;
  return buildGeocodeResultFromPoint(hit.point, hit.placeId);
}

export function getMapsConfigStatus() {
  return {
    hasGeocodeKey: Boolean(getGoogleGeocodeKey()),
    hasEmbedKey: Boolean(getGoogleEmbedKey()),
  };
}

export function normalizeAddressForMapCache(address: string): string {
  return address.trim().replace(/[\s　]+/g, " ");
}

/** クライアントでも使える: 保存済み座標から埋め込み URL を組み立てる */
export function buildMapResultFromStoredCoords(params: {
  address?: string | null;
  mapLat?: number;
  mapLng?: number;
  mapPlaceId?: string;
  mapGeocodedAddress?: string;
}): GeocodeResult | null {
  const address = normalizeAddressForMapCache(params.address ?? "");
  if (!address) return null;

  const lat = params.mapLat;
  const lng = params.mapLng;
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }

  const cachedAddress = normalizeAddressForMapCache(
    params.mapGeocodedAddress ?? "",
  );
  if (cachedAddress && cachedAddress !== address) return null;

  return buildGeocodeResultFromPoint(
    { lat, lng },
    params.mapPlaceId,
  );
}
