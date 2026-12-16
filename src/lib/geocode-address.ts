export type GeoPoint = {
  lat: number;
  lng: number;
};

export type GeocodeResult = GeoPoint & {
  embedUrl: string;
  mapsUrl: string;
  provider: "google-embed" | "none";
  placeId?: string;
  /** 確定に使った位置の精度（保存・再利用時の判定に使用） */
  accuracy?: MapAccuracy;
};

/** 店舗周辺の道路・建物が分かる初期ズーム（17〜18） */
export const JOB_MAP_DEFAULT_ZOOM = 18;

/**
 * 座標の精度。ピンに使えるのは次の3種類だけ。
 * - house   : 住居表示の「番・号」まで一致（国土地理院）
 * - building: 街区（番地）まで国土地理院で特定し、その街区内で Google が建物単位に絞り込めた
 * - google  : Google Geocoding API が ROOFTOP / RANGE_INTERPOLATED で返した（キー設定時のみ）
 * 町丁目だけ・街区の代表点だけのような曖昧な結果は、ピンに使わない。
 */
export type MapAccuracy = "house" | "building" | "google";

type CacheEntry = {
  outcome: GeocodeOutcome;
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

/**
 * 街区の代表点（国土地理院）と建物単位の位置（Google）の許容距離（m）。
 * 札幌の1街区は約100m四方。これを超えて離れている場合は、別の場所を
 * 指している可能性が高いので採用しない。
 */
const BLOCK_REFINE_TOLERANCE_M = 120;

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

/** 2点間の距離（メートル） */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---------------------------------------------------------------------------
// 住所の正規化
// ---------------------------------------------------------------------------

const KANJI_DIGIT: Record<string, number> = {
  〇: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function kanjiNumeralToNumber(value: string): number | null {
  if (!/^[〇一二三四五六七八九十]+$/.test(value)) return null;
  if (value.includes("十")) {
    const [tensRaw, onesRaw = ""] = value.split("十");
    const tens = tensRaw ? KANJI_DIGIT[tensRaw] : 1;
    const ones = onesRaw ? KANJI_DIGIT[onesRaw] : 0;
    if (tens === undefined || ones === undefined) return null;
    return tens * 10 + ones;
  }
  let result = 0;
  for (const ch of value) {
    const digit = KANJI_DIGIT[ch];
    if (digit === undefined) return null;
    result = result * 10 + digit;
  }
  return result;
}

/** 「北二十四条」「琴似一条」「四丁目」などの漢数字を算用数字へ */
function normalizeKanjiNumerals(value: string): string {
  return value.replace(/([〇一二三四五六七八九十]+)(?=条|丁目)/g, (match, num) => {
    const converted = kanjiNumeralToNumber(num);
    return converted === null ? match : String(converted);
  });
}

/** 住所の表記ゆれを揃える（ビル名・階数は残す） */
function normalizeAddressText(raw: string): string {
  let text = toHalfWidthDigits(raw.trim())
    // 住所区切りのダッシュのみ（カタカナ長音「ー」は置換しない）
    .replace(/[−‐–—]/g, "-")
    .replace(/〒\s*\d{3}-?\d{4}/g, " ")
    .replace(/[（(].*?[）)]/g, " ")
    .replace(/旧\s*/g, " ");

  text = normalizeKanjiNumerals(text);

  // 「北24条西4-3-25」「琴似1条3-3-7」のように丁目が省略された表記 → 丁目を補う
  text = text.replace(/(\d+条[東西南北]?\d+)-(\d+)-(\d+)/g, "$1丁目$2-$3");

  // 南4西3 / 南4条西3 → 南4条西3丁目
  text = text.replace(
    /([東西南北])\s*(\d+)\s*条?\s*([東西南北])\s*(\d+)\s*(?:丁目)?/g,
    "$1$2条$3$4丁目",
  );

  return text.replace(/[\s　]+/g, " ").trim();
}

/** 階数・地下表記を落とす（ビル名は残す） */
function stripFloor(text: string): string {
  return text
    .replace(/\s*(地下|[BbＢｂ])?\s*[0-9]+\s*[FfＦｆ階].*$/u, "")
    .replace(/\s*[0-9]+\s*階.*$/u, "")
    .replace(/\s*地下\s*[0-9]*.*$/u, "")
    .replace(/\s+[BbＢｂ][0-9]+\s*$/u, "")
    .trim();
}

/** ビル名・階数・郵便番号・略記を落とした検索候補（具体的な順） */
export function buildAddressCandidates(address: string): string[] {
  const raw = address.trim();
  if (!raw) return [];

  const candidates: string[] = [];
  const add = (value: string) => {
    const normalized = value.replace(/[\s　]+/g, " ").trim();
    if (!normalized) return;
    if (!candidates.includes(normalized)) candidates.push(normalized);
  };

  const normalized = normalizeAddressText(raw);
  add(normalized);

  const withoutFloor = stripFloor(normalized);
  add(withoutFloor);

  // ビル名・施設名を丁目以降から除去（スペース無し連結にも対応）
  const withoutBuilding = withoutFloor
    .replace(
      /((?:丁目|番地|番|号|-)\s*[0-9-]*)\s*.*?(ビルディング|ビル|マンション|アパート|ハイツ|コーポ|館|タワー|plaza|PLAZA|SQUARE).*$/iu,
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

  // 建物名が番地の直後に続く場合（例: 5 G4ビル / 5-11 JASMAC札幌）も落とす
  add(
    withoutBuilding.replace(
      /(丁目\s*\d+(?:(?:番地|番|-)\d+)?(?:番地|番|号)?)\s+[^\d\s].*$/u,
      "$1",
    ),
  );

  const withPrefecture = candidates
    .filter((c) => /札幌/.test(c) && !/北海道/.test(c))
    .map((c) => `北海道${c}`);
  for (const c of withPrefecture) add(c);

  return candidates.slice(0, 10);
}

// ---------------------------------------------------------------------------
// 町丁目・番地の解析（検索結果が入力住所と一致するかの確認に使用）
// ---------------------------------------------------------------------------

type AddressLocationParts = {
  /** 例: 南6条西4丁目 / 琴似1条5丁目 */
  town: string;
  /** 街区・番地（例: 5-11 の 5） */
  block?: number;
  /** 号（例: 5-11 の 11） */
  lot?: number;
};

/** 「…区」の後ろから 町丁目 と 番地・号 を取り出す。取り出せない場合は null */
function parseAddressLocationParts(address: string): AddressLocationParts | null {
  const text = normalizeAddressText(address);
  const match = text.match(/区\s*(.+?\d+丁目)\s*(?:(\d+)(?:番地|番|-)?(\d+)?)?/u);
  if (!match) return null;
  const town = match[1].replace(/\s+/g, "");
  if (!town) return null;
  return {
    town,
    ...(match[2] ? { block: Number(match[2]) } : {}),
    ...(match[3] ? { lot: Number(match[3]) } : {}),
  };
}

function parseGsiTitle(title: string): AddressLocationParts | null {
  const text = normalizeKanjiNumerals(toHalfWidthDigits(title));
  const match = text.match(/区(.+?\d+丁目)(?:(\d+)(?:番地|番)?(?:(\d+)号?)?)?/u);
  if (!match) return null;
  return {
    town: match[1].replace(/\s+/g, ""),
    ...(match[2] ? { block: Number(match[2]) } : {}),
    ...(match[3] ? { lot: Number(match[3]) } : {}),
  };
}

/**
 * house : 住居表示の「番・号」まで一致
 * block : 街区（番地）まで一致。街区の代表点であり建物の位置ではない
 * area  : 町丁目までしか特定できない概算位置（ピンには使わない）
 */
type GsiPrecision = "house" | "block" | "area";

type GsiFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { title?: string };
};

function classifyGsiFeature(
  input: AddressLocationParts,
  feature: GsiFeature,
): GsiPrecision | null {
  const matched = parseGsiTitle(feature.properties?.title ?? "");
  if (!matched) return null;

  // 町丁目が異なる結果は別の場所
  if (matched.town !== input.town) return null;

  if (input.block === undefined || matched.block === undefined) return "area";
  // 別の番地に当たった場合は誤りの可能性が高い
  if (matched.block !== input.block) return null;

  if (
    input.lot !== undefined &&
    matched.lot !== undefined &&
    matched.lot === input.lot
  ) {
    return "house";
  }
  return "block";
}

const PRECISION_RANK: Record<GsiPrecision, number> = {
  house: 3,
  block: 2,
  area: 1,
};

type GsiLookup =
  | { status: "ok"; point: GeoPoint; precision: GsiPrecision }
  | { status: "none" }
  | { status: "error" };

async function searchGsi(query: string): Promise<GsiFeature[] | null> {
  const url = new URL("https://msearch.gsi.go.jp/address-search/AddressSearch");
  url.searchParams.set("q", query);
  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    console.error("[geocode] gsi http", response.status);
    return null;
  }
  return (await response.json()) as GsiFeature[];
}

/**
 * 国土地理院 住所検索API（キー不要）。
 * 町丁目・番地が入力住所と一致しない結果は採用しない。
 */
async function geocodeWithGsi(address: string): Promise<GsiLookup> {
  const input = parseAddressLocationParts(address);
  if (!input) return { status: "none" };

  let best: { point: GeoPoint; precision: GsiPrecision } | null = null;
  let hadError = false;

  for (const query of buildAddressCandidates(address)) {
    let features: GsiFeature[] | null = null;
    try {
      features = await searchGsi(query);
    } catch (error) {
      console.error("[geocode] gsi failed", error);
    }
    if (!features) {
      hadError = true;
      continue;
    }

    for (const feature of features) {
      const coords = feature.geometry?.coordinates;
      const point = acceptPoint(
        address,
        coords ? parsePoint(coords[1], coords[0]) : null,
      );
      if (!point) continue;
      const precision = classifyGsiFeature(input, feature);
      if (!precision) continue;
      if (!best || PRECISION_RANK[precision] > PRECISION_RANK[best.precision]) {
        best = { point, precision };
      }
      break;
    }

    // 街区以上の精度が得られたら、それ以上粗い候補は試さない
    if (best && best.precision !== "area") break;
  }

  if (best) return { status: "ok", ...best };
  return hadError ? { status: "error" } : { status: "none" };
}

/**
 * Google マップ（埋め込み）が住所から解決する位置。街区内での建物単位の絞り込みに使う。
 * 単独では採用せず、必ず国土地理院の街区位置との距離で検証する。
 */
async function geocodeWithGoogleMapsPage(query: string): Promise<GeoPoint | null> {
  const url = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&hl=ja&output=embed`;
  const response = await fetch(url, {
    headers: {
      "Accept-Language": "ja",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("[geocode] google maps page http", response.status);
    return null;
  }
  const html = await response.text();
  const match = html.match(/\[\[\[(\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+)\]/);
  if (!match) return null;
  return acceptPoint(query, parsePoint(match[3], match[2]));
}

function buildBuildingQuery(address: string): string {
  const withoutFloor = stripFloor(normalizeAddressText(address));
  return /札幌/.test(withoutFloor) && !/北海道/.test(withoutFloor)
    ? `北海道${withoutFloor}`
    : withoutFloor;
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

/**
 * Google Geocoding API（キー設定時のみ）。
 * 建物・番地レベル（ROOFTOP / RANGE_INTERPOLATED）で、部分一致でない結果だけ採用。
 */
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
      partial_match?: boolean;
      geometry?: {
        location_type?: string;
        location?: { lat?: number; lng?: number };
      };
    }>;
  };

  if (data.status && data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    console.error("[geocode] google status", {
      status: data.status,
      error_message: data.error_message,
    });
  }

  const first = data.results?.[0];
  if (data.status !== "OK" || !first?.geometry?.location) return null;

  // 住所の一部だけ一致 / 町丁目・地域の中心などの概算位置は採用しない
  const locationType = first.geometry.location_type;
  if (first.partial_match) return null;
  if (locationType !== "ROOFTOP" && locationType !== "RANGE_INTERPOLATED") {
    return null;
  }

  const point = acceptPoint(
    address,
    parsePoint(first.geometry.location.lat, first.geometry.location.lng),
  );
  if (!point) return null;
  return { point, placeId: first.place_id };
}

// ---------------------------------------------------------------------------
// 住所 → 座標
// ---------------------------------------------------------------------------

export type GeocodeLookupResult = {
  point: GeoPoint;
  placeId?: string;
  accuracy: MapAccuracy;
};

export type GeocodeOutcome =
  | ({ status: "ok" } & GeocodeLookupResult)
  /** 住所から正確な位置を確定できなかった（ピンを出してはいけない） */
  | { status: "unresolved"; reason: string }
  /** 外部サービスの障害など。結果は保存せず、次回再試行する */
  | { status: "error" };

/**
 * 住所を緯度経度へ変換する。確定できた場合のみ座標を返す。
 *
 * 1) Google Geocoding API（キー設定時）: ROOFTOP / RANGE_INTERPOLATED のみ
 * 2) 国土地理院で町丁目・番地が一致する位置を特定
 *    - 番・号まで一致 → そのまま採用（house）
 *    - 街区まで一致 → Google マップで建物単位に絞り込み、街区の代表点から
 *      許容距離内の場合だけ採用（building）。確認できなければ採用しない
 *    - 町丁目だけ / 番地が一致しない → 採用しない
 * OpenStreetMap(Nominatim) の曖昧一致は使用しない。
 */
export async function geocodeAddressDetailed(
  address: string,
): Promise<GeocodeOutcome> {
  const trimmed = address.trim();
  if (!trimmed) return { status: "unresolved", reason: "住所が空です" };

  const key = cacheKey(trimmed);
  const cached = memoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.outcome;

  let outcome: GeocodeOutcome;
  try {
    outcome = await resolveOutcome(trimmed);
  } catch (error) {
    console.error("[geocode] lookup failed", error);
    outcome = { status: "error" };
  }

  memoryCache.set(key, {
    outcome,
    expiresAt:
      Date.now() + (outcome.status === "ok" ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
  });
  return outcome;
}

async function resolveOutcome(address: string): Promise<GeocodeOutcome> {
  const googleKey = getGoogleGeocodeKey();
  if (googleKey) {
    for (const candidate of buildAddressCandidates(address)) {
      const hit = await geocodeWithGoogle(candidate, googleKey);
      if (hit) {
        return {
          status: "ok",
          point: hit.point,
          placeId: hit.placeId,
          accuracy: "google",
        };
      }
    }
  }

  const gsi = await geocodeWithGsi(address);
  if (gsi.status === "error") return { status: "error" };
  if (gsi.status === "none") {
    return {
      status: "unresolved",
      reason: "住所に一致する町丁目・番地が見つかりません",
    };
  }

  if (gsi.precision === "house") {
    return { status: "ok", point: gsi.point, accuracy: "house" };
  }

  if (gsi.precision === "area") {
    return {
      status: "unresolved",
      reason: "番地まで特定できず、町丁目の概算位置しか得られません",
    };
  }

  // 街区まで一致: Google で建物単位に絞り込み、街区の代表点から許容距離内なら採用
  let refined: GeoPoint | null = null;
  try {
    refined = await geocodeWithGoogleMapsPage(buildBuildingQuery(address));
  } catch (error) {
    console.error("[geocode] google maps page failed", error);
    return { status: "error" };
  }
  if (!refined) {
    return {
      status: "unresolved",
      reason: "街区までしか特定できず、建物の位置を確認できません",
    };
  }
  if (distanceMeters(gsi.point, refined) > BLOCK_REFINE_TOLERANCE_M) {
    return {
      status: "unresolved",
      reason: "建物位置の検索結果が住所の街区と一致しません",
    };
  }
  return { status: "ok", point: refined, accuracy: "building" };
}

/** 確定できた場合のみ返す（従来の呼び出し元との互換用） */
export async function geocodeAddress(
  address: string,
): Promise<GeocodeLookupResult | null> {
  const outcome = await geocodeAddressDetailed(address);
  if (outcome.status !== "ok") return null;
  return {
    point: outcome.point,
    placeId: outcome.placeId,
    accuracy: outcome.accuracy,
  };
}

// ---------------------------------------------------------------------------
// URL（サイト内の埋め込みと「Googleマップで見る」は必ず同じ座標）
// ---------------------------------------------------------------------------

function formatCoord(value: number): string {
  return String(Math.round(value * 1e7) / 1e7);
}

/**
 * Google マップを外部アプリ／タブで開く。
 * 埋め込みと同じ緯度経度を直接指定（住所文字列検索や Place ID は使わない）。
 */
export function buildSingleMarkerMapsUrl(
  point: GeoPoint,
  zoom: number = JOB_MAP_DEFAULT_ZOOM,
  _placeId?: string,
): string {
  const coords = `${formatCoord(point.lat)},${formatCoord(point.lng)}`;
  return `https://www.google.com/maps?q=${coords}&ll=${coords}&z=${zoom}&hl=ja`;
}

/**
 * 通常の Google マップ埋め込み（APIキー不要）。
 * 緯度経度指定で赤いピンを1本だけ表示する。
 */
export function buildSingleMarkerEmbedUrl(
  point: GeoPoint,
  zoom: number = JOB_MAP_DEFAULT_ZOOM,
  _placeId?: string,
): {
  embedUrl: string;
  provider: GeocodeResult["provider"];
} {
  const coords = `${formatCoord(point.lat)},${formatCoord(point.lng)}`;
  return {
    provider: "google-embed",
    embedUrl: `https://maps.google.com/maps?q=${coords}&ll=${coords}&hl=ja&z=${zoom}&t=m&output=embed`,
  };
}

export function buildGeocodeResultFromPoint(
  point: GeoPoint,
  placeId?: string,
  accuracy?: MapAccuracy,
): GeocodeResult {
  const { embedUrl, provider } = buildSingleMarkerEmbedUrl(
    point,
    JOB_MAP_DEFAULT_ZOOM,
  );
  return {
    ...point,
    embedUrl,
    mapsUrl: buildSingleMarkerMapsUrl(point, JOB_MAP_DEFAULT_ZOOM),
    provider,
    ...(placeId ? { placeId } : {}),
    ...(accuracy ? { accuracy } : {}),
  };
}

export async function resolveJobMapUrls(
  address: string,
): Promise<GeocodeResult | null> {
  const hit = await geocodeAddress(address);
  if (!hit) return null;
  return buildGeocodeResultFromPoint(hit.point, hit.placeId, hit.accuracy);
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

// ---------------------------------------------------------------------------
// DB に保存した座標の扱い（既存カラムのみ使用・DB構造は変更しない）
//
// jobs.map_place_id に「判定方式のバージョンと精度」を記録する。
//   v2;house / v2;building / v2;google[;PlaceID] : 確定済みの座標
//   v2;none                                       : 確定できなかった住所
// この記録が無い座標（旧方式で自動保存されたもの）は信用せず、再判定する。
// ---------------------------------------------------------------------------

const MAP_CACHE_VERSION = "v2";

export type MapCacheMeta =
  | { kind: "ok"; accuracy: MapAccuracy; placeId?: string }
  | { kind: "none" };

export function encodeMapCacheMeta(
  meta: { accuracy: MapAccuracy; placeId?: string } | null,
): string {
  if (!meta) return `${MAP_CACHE_VERSION};none`;
  return meta.placeId?.trim()
    ? `${MAP_CACHE_VERSION};${meta.accuracy};${meta.placeId.trim()}`
    : `${MAP_CACHE_VERSION};${meta.accuracy}`;
}

export function decodeMapCacheMeta(raw: string | null | undefined): MapCacheMeta | null {
  const value = raw?.trim();
  if (!value) return null;
  const [version, kind, placeId] = value.split(";");
  if (version !== MAP_CACHE_VERSION) return null;
  if (kind === "none") return { kind: "none" };
  if (kind === "house" || kind === "building" || kind === "google") {
    return { kind: "ok", accuracy: kind, ...(placeId ? { placeId } : {}) };
  }
  return null;
}

/** 同じ住所について「確定できなかった」と判定済みか */
export function isMapUnresolvedCached(params: {
  address?: string | null;
  mapPlaceId?: string;
  mapGeocodedAddress?: string;
}): boolean {
  const meta = decodeMapCacheMeta(params.mapPlaceId);
  if (meta?.kind !== "none") return false;
  const address = normalizeAddressForMapCache(params.address ?? "");
  const cachedAddress = normalizeAddressForMapCache(
    params.mapGeocodedAddress ?? "",
  );
  return Boolean(address) && address === cachedAddress;
}

/** クライアントでも使える: 確定済みの保存座標から埋め込み URL を組み立てる */
export function buildMapResultFromStoredCoords(params: {
  address?: string | null;
  mapLat?: number;
  mapLng?: number;
  mapPlaceId?: string;
  mapGeocodedAddress?: string;
}): GeocodeResult | null {
  const address = normalizeAddressForMapCache(params.address ?? "");
  if (!address) return null;

  // 判定方式の記録が無い座標（旧方式の自動保存）は使わない
  const meta = decodeMapCacheMeta(params.mapPlaceId);
  if (meta?.kind !== "ok") return null;

  const point = parsePoint(params.mapLat, params.mapLng);
  if (!point || !isInHokkaido(point)) return null;

  const cachedAddress = normalizeAddressForMapCache(
    params.mapGeocodedAddress ?? "",
  );
  if (!cachedAddress || cachedAddress !== address) return null;

  return buildGeocodeResultFromPoint(point, meta.placeId, meta.accuracy);
}
