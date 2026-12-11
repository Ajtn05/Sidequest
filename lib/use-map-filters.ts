"use client";

import { useEffect, useState } from "react";
import type { Place } from "./types";

export type MapFilters = Record<
  "quests" | "players" | "places" | Place["kind"],
  boolean
>;

const allMapFilters: MapFilters = {
  quests: true,
  players: true,
  places: true,
  favorite: true,
  date: true,
  plan: true,
  memory: true,
};

const storageKey = "sidequest-map-filters";

export function useMapFilters() {
  const [filters, setFilters] = useState<MapFilters | null>(null);

  useEffect(() => {
    let restored = allMapFilters;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const values = JSON.parse(stored);
        restored = { ...allMapFilters };
        for (const key of Object.keys(restored) as (keyof MapFilters)[]) {
          if (typeof values?.[key] === "boolean") restored[key] = values[key];
        }
      } else if (localStorage.getItem("sidequest-show-places") === "false") {
        restored = { ...allMapFilters, places: false };
      }
    } catch {
      // Use the default view when storage is unavailable.
    }
    queueMicrotask(() => setFilters((current) => current ?? restored));
  }, []);

  useEffect(() => {
    if (!filters) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(filters));
    } catch {
      // Changes still apply for this visit.
    }
  }, [filters]);

  function setFilter(layer: keyof MapFilters, visible: boolean) {
    setFilters((current) => ({
      ...(current ?? allMapFilters),
      [layer]: visible,
    }));
  }

  function revealOnMap(layer: "quests" | Place["kind"]) {
    setFilters((current) => ({
      ...(current ?? allMapFilters),
      ...(layer === "quests" ? {} : { places: true }),
      [layer]: true,
    }));
  }

  return {
    filters: filters ?? allMapFilters,
    setFilter,
    revealOnMap,
    resetFilters: () => setFilters(allMapFilters),
  };
}
