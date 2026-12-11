import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/place-search/route.ts";
import { parseGoogleMapsLink } from "../lib/google-maps.ts";

function searchRequest(url, ip) {
  return new Request(url, {
    headers: { "x-forwarded-for": ip },
  });
}

test("place search uses hosted geocoding, sets Cache-Control, and limits the precision of the search bias", async (t) => {
  const previous = process.env.OVERPASS_CH_API_KEY;
  process.env.OVERPASS_CH_API_KEY = "test-key";
  t.after(() => {
    if (previous === undefined) delete process.env.OVERPASS_CH_API_KEY;
    else process.env.OVERPASS_CH_API_KEY = previous;
  });
  const feature = {
    geometry: { coordinates: [121.0534, 14.5456] },
    properties: { name: "SM Aura" },
  };
  const fetch = t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    assert.equal(url.hostname, "api.overpass.ch");
    assert.equal(url.pathname, "/v1/test-key/geocode/api");
    assert.equal(url.searchParams.get("q"), "SM Aura Taguig");
    assert.equal(url.searchParams.get("lat"), "14.55");
    assert.equal(url.searchParams.get("lon"), "121.05");
    return Response.json({ features: [feature] });
  });
  const url =
    "https://example.com/api/place-search?q=SM+Aura+Taguig&lat=14.5515&lon=121.047";
  const response = await GET(searchRequest(url, "203.0.113.10"));
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("cache-control"),
    "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
  );
  assert.deepEqual(await response.json(), { features: [feature] });
  assert.equal(fetch.mock.callCount(), 1);
});

test("place search reports provider failure separately from zero matches", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}, { status: 503 }),
  );
  const ip = "203.0.113.11";
  const invalid = await GET(
    searchRequest("https://example.com/api/place-search?q=x", ip),
  );
  assert.equal(invalid.status, 400);
  assert.equal(fetch.mock.callCount(), 0);
  const unavailable = await GET(
    searchRequest("https://example.com/api/place-search?q=SM+Aura", ip),
  );
  assert.equal(unavailable.status, 503);
  fetch.mock.mockImplementation(async () => Response.json({ features: [] }));
  const unmatched = await GET(
    searchRequest("https://example.com/api/place-search?q=SM+Aura", ip),
  );
  assert.equal(unmatched.status, 200);
  assert.equal(
    unmatched.headers.get("cache-control"),
    "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
  );
  assert.deepEqual(await unmatched.json(), { features: [] });
});

test("place search rate limits excessive requests per IP with 429 and Retry-After", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ features: [] }),
  );
  const limitedIp = "198.51.100.42";
  for (let i = 0; i < 30; i++) {
    const res = await GET(
      searchRequest(
        `https://example.com/api/place-search?q=Coffee+${i}`,
        limitedIp,
      ),
    );
    assert.equal(res.status, 200);
  }

  const blocked = await GET(
    searchRequest(
      "https://example.com/api/place-search?q=Coffee+31",
      limitedIp,
    ),
  );
  assert.equal(blocked.status, 429);
  const retryAfter = Number(blocked.headers.get("retry-after"));
  assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);
  assert.deepEqual(await blocked.json(), {
    error: "Too many search requests. Please wait a moment.",
  });

  const otherIp = await GET(
    searchRequest(
      "https://example.com/api/place-search?q=Coffee+other",
      "198.51.100.43",
    ),
  );
  assert.equal(otherIp.status, 200);
});

test("parseGoogleMapsLink supports regional domains, root query links, short links, and rejects spoofed hosts", () => {
  assert.deepEqual(
    parseGoogleMapsLink("https://www.google.co.uk/maps/place/Cafe+London"),
    {
      url: "https://www.google.co.uk/maps/place/Cafe+London",
      name: "Cafe London",
      latitude: null,
      longitude: null,
    },
  );
  assert.deepEqual(
    parseGoogleMapsLink("https://google.co.jp/maps/place/Ramen+Shop/@35.68,139.76,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d35.6812!4d139.7671"),
    {
      url: "https://google.co.jp/maps/place/Ramen+Shop/@35.68,139.76,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d35.6812!4d139.7671",
      name: "Ramen Shop",
      latitude: 35.6812,
      longitude: 139.7671,
    },
  );
  assert.deepEqual(
    parseGoogleMapsLink("https://maps.google.com/?q=14.55,121.05"),
    {
      url: "https://maps.google.com/?q=14.55,121.05",
      name: "",
      latitude: 14.55,
      longitude: 121.05,
    },
  );
  assert.deepEqual(
    parseGoogleMapsLink(
      "https://maps.google.com.sg/?q=Marina+Bay&ll=1.2834,103.8607",
    ),
    {
      url: "https://maps.google.com.sg/?q=Marina+Bay&ll=1.2834,103.8607",
      name: "Marina Bay",
      latitude: 1.2834,
      longitude: 103.8607,
    },
  );
  assert.deepEqual(
    parseGoogleMapsLink("https://maps.app.goo.gl/Example123"),
    {
      url: "https://maps.app.goo.gl/Example123",
      name: "",
      latitude: null,
      longitude: null,
    },
  );
  assert.deepEqual(
    parseGoogleMapsLink("https://goo.gl/maps/abc_123-Z"),
    {
      url: "https://goo.gl/maps/abc_123-Z",
      name: "",
      latitude: null,
      longitude: null,
    },
  );

  for (const invalid of [
    "https://google.com.evil.test/maps/place/foo",
    "https://maps.google.com.evil.test/?q=14.55,121.05",
    "https://maps.app.goo.gl.example.org/NotGoogle",
    "http://www.google.com/maps/place/Cafe",
    "https://user:pass@www.google.com/maps/place/Cafe",
    "https://www.google.com:8443/maps/place/Cafe",
    "https://maps.google.com/",
    "https://maps.google.com/?",
  ]) {
    assert.equal(parseGoogleMapsLink(invalid), null, `Expected null for ${invalid}`);
  }
});
