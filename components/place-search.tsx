"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { googleMapsSearch, parseGoogleMapsLink } from "@/lib/google-maps";

export type LocationResult = {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

function looksLikeLink(query: string) {
  return /^(?:https?:|www\.|maps\.app\.|goo\.gl\/)/i.test(query);
}

export default function PlaceSearch({
  center,
  onSelect,
  mapsLink,
  onLinkChange,
}: {
  center?: { latitude: number; longitude: number };
  onSelect: (place: LocationResult) => void;
  mapsLink?: string | null;
  onLinkChange: (link: ReturnType<typeof parseGoogleMapsLink>) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocationResult[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (debounce.current !== null) clearTimeout(debounce.current);
      request.current?.abort();
      request.current = null;
    },
    [],
  );

  const isLink = looksLikeLink(query.trim());

  function cancelSearch() {
    if (debounce.current !== null) clearTimeout(debounce.current);
    debounce.current = null;
    request.current?.abort();
    request.current = null;
  }

  async function search(value: string) {
    cancelSearch();
    if (looksLikeLink(value)) {
      const link = parseGoogleMapsLink(value);
      if (!link) {
        setMessage("Paste an HTTPS link from Google Maps.");
        return;
      }
      onLinkChange(link);
      setQuery("");
      setMessage(
        link.latitude === null
          ? "Link attached. Search or drop a pin if you want it on the Sidequest map."
          : "Link attached and pin placed.",
      );
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setResults([]);
    setMessage("");
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const url = new URL("/api/place-search", window.location.origin);
      url.searchParams.set("q", value);
      if (center) {
        url.searchParams.set("lat", String(center.latitude));
        url.searchParams.set("lon", String(center.longitude));
      }
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error("Search unavailable");
      const data = await response.json();
      const found: LocationResult[] = [];
      const seen = new Set<string>();
      for (const feature of data.features || []) {
        const [longitude, latitude] = feature.geometry?.coordinates || [];
        const properties = feature.properties || {};
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
        const address = [
          [properties.housenumber, properties.street].filter(Boolean).join(" "),
          properties.locality,
          properties.district,
          properties.city,
          properties.state,
          properties.country,
        ]
          .filter(Boolean)
          .join(", ");
        const name = properties.name || address || "Selected location";
        const key = JSON.stringify([
          name,
          latitude.toFixed(4),
          longitude.toFixed(4),
        ]);
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({
          name,
          address,
          latitude,
          longitude,
        });
      }
      if (request.current !== controller || controller.signal.aborted) return;
      setResults(found);
      if (!found.length)
        setMessage(
          "No places found. Try a business name and city, or choose a spot on the map.",
        );
    } catch {
      if (request.current === controller)
        setMessage(
          "Search is unavailable. Try again or choose a spot on the map.",
        );
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) setBusy(false);
    }
  }

  function updateQuery(value: string, suggest = true) {
    cancelSearch();
    setQuery(value);
    setBusy(false);
    setResults([]);
    setMessage("");
    const term = value.trim();
    if (
      suggest &&
      term.length >= 3 &&
      term.length <= 200 &&
      !looksLikeLink(term)
    ) {
      debounce.current = setTimeout(() => void search(term), 400);
    }
  }

  return (
    <div className="place-search">
      <label htmlFor={id}>Find an establishment</label>
      <div className="input-action">
        <input
          id={id}
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          aria-controls={`${id}-results`}
          placeholder="Name, address, or Google Maps link"
          maxLength={2048}
          onChange={(event) =>
            updateQuery(
              event.target.value,
              !(event.nativeEvent as InputEvent).isComposing,
            )
          }
          onCompositionEnd={(event) => updateQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (
              event.key === "Escape" &&
              (results.length || busy || debounce.current !== null)
            ) {
              event.preventDefault();
              cancelSearch();
              setResults([]);
              setBusy(false);
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (
                !busy &&
                query.trim().length >= 2 &&
                (isLink || query.trim().length <= 200)
              )
                void search(query.trim());
            }
          }}
        />
        <button
          type="button"
          className="button"
          aria-label={
            isLink ? "Attach Google Maps link" : "Search establishments"
          }
          disabled={
            busy ||
            query.trim().length < 2 ||
            (!isLink && query.trim().length > 200)
          }
          onClick={() => void search(query.trim())}
        >
          {isLink ? <ExternalLink size={16} /> : <Search size={16} />}
        </button>
      </div>
      {mapsLink && (
        <div className="attached-map-link">
          <a href={mapsLink} target="_blank" rel="noopener noreferrer">
            Open attached Google Maps link <ExternalLink size={12} />
          </a>
          <button
            type="button"
            onClick={() => {
              onLinkChange(null);
              setMessage("");
            }}
          >
            Remove link
          </button>
        </div>
      )}
      {query.trim().length >= 2 && !isLink && (
        <a
          className="search-google-link"
          href={googleMapsSearch(query.trim())}
          target="_blank"
          rel="noopener noreferrer"
        >
          Search Google Maps <ExternalLink size={12} />
        </a>
      )}
      {busy && <p role="status">Searching…</p>}
      {message && <p role="status">{message}</p>}
      <ul
        id={`${id}-results`}
        className="location-results"
        aria-label="Establishment results"
        hidden={results.length === 0}
      >
        {results.map((result, index) => (
          <li key={index}>
            <button
              type="button"
              onClick={() => {
                onSelect(result);
                setQuery(result.name);
                setResults([]);
                setMessage("Location selected.");
              }}
            >
              <strong>{result.name}</strong>
              <small>{result.address}</small>
            </button>
          </li>
        ))}
      </ul>
      <small className="search-credit">
        Search data © OpenStreetMap contributors · Photon
      </small>
    </div>
  );
}
