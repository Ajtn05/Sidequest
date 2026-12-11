export const maxDuration = 15;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_MAX_KEYS = 2_000;
const requestLog = new Map<string, number[]>();

function getClientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

function checkRateLimit(ip: string, now = Date.now()) {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (requestLog.size >= RATE_LIMIT_MAX_KEYS) {
    for (const [key, timestamps] of requestLog) {
      const recent = timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) requestLog.delete(key);
      else requestLog.set(key, recent);
    }
    while (requestLog.size >= RATE_LIMIT_MAX_KEYS) {
      const oldestKey = requestLog.keys().next().value;
      if (oldestKey === undefined) break;
      requestLog.delete(oldestKey);
    }
  }

  const existing = requestLog.get(ip) ?? [];
  const recent = existing.filter((t) => t > cutoff);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLog.set(ip, recent);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    return { allowed: false as const, retryAfterSeconds };
  }

  recent.push(now);
  requestLog.delete(ip);
  requestLog.set(ip, recent);
  return { allowed: true as const, retryAfterSeconds: 0 };
}

function coordinate(value: string | null, limit: number) {
  if (!value?.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit
    ? number.toFixed(2)
    : null;
}

export async function GET(request: Request) {
  const rate = checkRateLimit(getClientIp(request));
  if (!rate.allowed) {
    return Response.json(
      { error: "Too many search requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
        },
      },
    );
  }

  const input = new URL(request.url).searchParams;
  const query = input.get("q")?.trim();
  if (!query || query.length < 2 || query.length > 200) {
    return Response.json(
      { error: "Enter a place name or address." },
      { status: 400 },
    );
  }

  const params = new URLSearchParams({ q: query, limit: "8" });
  const lat = coordinate(input.get("lat"), 90);
  const lon = coordinate(input.get("lon"), 180);
  if (lat !== null && lon !== null) {
    params.set("lat", lat);
    params.set("lon", lon);
  }

  const endpoints = ["https://photon.komoot.io/api"];
  const key = process.env.OVERPASS_CH_API_KEY;
  if (key) {
    endpoints.unshift(
      `https://api.overpass.ch/v1/${encodeURIComponent(key)}/geocode/api`,
    );
  }

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(`${endpoint}?${params}`, {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
        headers: {
          Accept: "application/json",
          "User-Agent": "Sidequest place search",
        },
      });
      if (!response.ok) continue;
      const data = await response.json();
      if (Array.isArray(data?.features)) {
        return Response.json(
          { features: data.features.slice(0, 8) },
          {
            headers: {
              "Cache-Control":
                "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
            },
          },
        );
      }
    } catch {
      if (request.signal.aborted) break;
    }
  }

  return Response.json(
    { error: "Place search is temporarily unavailable." },
    { status: 503 },
  );
}
