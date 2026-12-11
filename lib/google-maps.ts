import type { PlaceInput } from "./types";

export function parseGoogleMapsLink(value: string) {
  const input = value.trim();
  if (input.length > 2048 || /[\s\u0000-\u001f\u007f]/.test(input)) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return null;

  const isShort =
    (url.hostname === "maps.app.goo.gl" &&
      /^\/[\w-]+\/?$/.test(url.pathname)) ||
    (url.hostname === "goo.gl" && /^\/maps\/[\w-]+\/?$/.test(url.pathname));
  const isLong =
    /^(?:(?:www|maps)\.)?google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(
      url.hostname,
    ) && /^\/maps(?:\/|$)/.test(url.pathname);
  const isMapsRootQuery =
    /^maps\.google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(
      url.hostname,
    ) &&
    url.pathname === "/" &&
    url.search.length > 1;
  if (!isShort && !isLong && !isMapsRootQuery) return null;

  const namedPlace = url.pathname.match(/^\/maps\/place\/([^/]+)/)?.[1];
  let name = url.searchParams.get("query") || url.searchParams.get("q") || "";
  if (namedPlace) {
    try {
      name = decodeURIComponent(namedPlace.replace(/\+/g, " "));
    } catch {
      // The link can still be saved if its label cannot be decoded.
    }
  }

  // An @lat,lng pair is often just the camera center. Use the actual pin or a
  // coordinate explicitly entered as the search query.
  const pin = url.href.match(
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=[!&#/]|$)/,
  );
  const coordinates = name
    .trim()
    .match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
  const ll = (url.searchParams.get("ll") || "")
    .trim()
    .match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
  const point = coordinates || pin || ll;
  const latitude = point ? Number(point[1]) : null;
  const longitude = point ? Number(point[2]) : null;
  const valid =
    latitude !== null &&
    longitude !== null &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;
  return {
    url: url.href,
    name: coordinates ? "" : name.trim(),
    latitude: valid ? latitude : null,
    longitude: valid ? longitude : null,
  };
}

export function googleMapsSearch(query: string) {
  const params = new URLSearchParams({ api: "1", query });
  return `https://www.google.com/maps/search/?${params}`;
}
export function placeLocationQuery({
  latitude,
  longitude,
  location_name,
}: Pick<PlaceInput, "latitude" | "longitude" | "location_name">) {
  return latitude != null && longitude != null
    ? `${latitude},${longitude}`
    : location_name?.trim();
}
