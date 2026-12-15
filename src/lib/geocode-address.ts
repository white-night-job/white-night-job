export type GeoPoint = {
  lat: number;
  lng: number;
};

const memoryCache = new Map<string, GeoPoint | null>();

function cacheKey(address: string): string {
  return address.trim().replace(/\s+/g, " ");
}

function parsePoint(latRaw: unknown, lngRaw: unknown): GeoPoint | null {
  const lat = typeof latRaw === "number" ? latRaw : Number(latRaw);
  const lng = typeof lngRaw === "number" ? lngRaw : Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

async function geocodeWithGoogle(address: string, apiKey: string): Promise<GeoPoint | null> {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("language", "ja");
  url.searchParams.set("region", "jp");
  url.searchParams.set("key", apiKey);

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    next: { revalidate: 60 * 60 * 24 * 30 },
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
  const query =
    /日本|japan/i.test(address) ? address : `${address}, 日本`;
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
    next: { revalidate: 60 * 60 * 24 * 30 },
  });
  if (!response.ok) return null;

  const data = (await response.json()) as Array<{ lat?: string; lon?: string }>;
  const first = data[0];
  if (!first) return null;
  return parsePoint(first.lat, first.lon);
}

/**
 * 住所を緯度経度へ変換する。
 * GOOGLE_MAPS_API_KEY があれば Google Geocoding、なければ Nominatim。
 */
export async function geocodeAddress(address: string): Promise<GeoPoint | null> {
  const trimmed = address.trim();
  if (!trimmed) return null;

  const key = cacheKey(trimmed);
  if (memoryCache.has(key)) {
    return memoryCache.get(key) ?? null;
  }

  const googleKey =
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_GEOCODING_API_KEY?.trim() ||
    "";

  let point: GeoPoint | null = null;
  try {
    point = googleKey
      ? await geocodeWithGoogle(trimmed, googleKey)
      : await geocodeWithNominatim(trimmed);
    // Google 失敗時は Nominatim にフォールバック
    if (!point && googleKey) {
      point = await geocodeWithNominatim(trimmed);
    }
  } catch {
    point = null;
  }

  memoryCache.set(key, point);
  return point;
}

/** 単一ピン用の Google マップ埋め込み URL（周辺の検索ピンを出さない） */
export function buildSingleMarkerEmbedUrl(point: GeoPoint, zoom = 16): string {
  const q = `loc:${point.lat},${point.lng}`;
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&hl=ja&z=${zoom}&output=embed`;
}
