"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as maplibregl from "maplibre-gl";
import type { StyleSpecification, Map as MapType } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Plus,
  Minus,
  LocateFixed,
  Navigation,
  LoaderCircle,
  MapPin,
  Flag,
  Bookmark,
  CalendarDays,
  Target,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { createMapPin, updateMapPin } from "@/lib/map-pin";
import MapCard from "./map-card";
import { mapLocation } from "@/lib/map-location";
import MapPlaces, { placeIcons, type PlacesProps } from "./map-places";
import { demoQuests } from "@/lib/demo";
import type { useMapFilters } from "@/lib/use-map-filters";
import type { Place, Profile, Quest } from "@/lib/types";

const placeFilterLabels = {
  favorite: "Favorite spots",
  date: "Date ideas",
  plan: "Planned dates",
  memory: "Memories",
} satisfies Record<Place["kind"], string>;
const placeFilterKinds = Object.keys(placeFilterLabels) as Place["kind"][];

export default function WorldMap({
  profiles,
  quests,
  demo,
  selected,
  onSelect,
  picking,
  onPick,
  mapFocus,
  savedPlaces,
  questPanel,
  plansPanel,
  missionPanel,
  desktopPanelTarget,
  mapCard,
  mapFilters,
}: {
  mapCard?: {
    quest: Quest;
    initial: string;
    content: ReactNode;
    onClose: () => void;
  } | null;
  desktopPanelTarget: HTMLDivElement | null;
  missionPanel: ReactNode;
  questPanel: ReactNode;
  plansPanel: ReactNode;
  savedPlaces?: PlacesProps;
  profiles: Profile[];
  quests: Quest[];
  demo: boolean;
  selected: string | null;
  onSelect: (q: Quest) => void;
  picking?: boolean;
  onPick?: (lat: number, lng: number, name?: string) => void;
  mapFocus?: [number, number] | null;
  mapFilters: ReturnType<typeof useMapFilters>;
}) {
  const { filters, setFilter, revealOnMap, resetFilters } = mapFilters;
  const { quests: showQuests, players: showPlayers } = filters;
  const hasFilters =
    !showQuests ||
    !showPlayers ||
    (!!savedPlaces &&
      (!filters.places || placeFilterKinds.some((kind) => !filters[kind])));
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 681px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const desktopPanels = desktop && !!desktopPanelTarget;
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapType | null>(null);
  const playerMarkers = useRef(
    new Map<string, { marker: maplibregl.Marker; element: HTMLElement }>(),
  );
  const questMarkers = useRef(
    new Map<
      string,
      { marker: maplibregl.Marker; element: HTMLElement; quest: Quest }
    >(),
  );
  const centeredWorld = useRef<string | null>(null);
  const onPickRef = useRef(onPick);
  const pickingRef = useRef(picking);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onPickRef.current = onPick;
    pickingRef.current = picking;
  }, [onPick, picking]);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);
  const [loadedMap, setLoadedMap] = useState<MapType | null>(null);
  const loaded = !!loadedMap;
  const [failed, setFailed] = useState(false);
  const [bearing, setBearing] = useState(-16);
  const [panel, setPanel] = useState<
    "mission" | "quests" | "plans" | "places" | "filters" | null
  >(null);
  const filtersButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!container.current || map.current) return;
    let disposed = false;
    const controller = new AbortController();
    async function init() {
      try {
        const response = await fetch(
          "https://tiles.openfreemap.org/styles/liberty",
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Map unavailable");
        const style = (await response.json()) as StyleSpecification;
        for (const layer of style.layers) {
          if (layer.type === "background")
            layer.paint = { ...layer.paint, "background-color": "#aab1c0" };
          if (layer.type === "fill") {
            const id = layer.id.toLowerCase();
            layer.paint = {
              ...layer.paint,
              "fill-color": id.includes("water")
                ? "#6d9faa"
                : id.includes("park") ||
                    id.includes("wood") ||
                    id.includes("grass") ||
                    id.includes("landcover")
                  ? "#8d9e88"
                  : id.includes("building")
                    ? "#929daf"
                    : "#aab1c0",
            };
          }
          if (layer.type === "line" && /road|bridge|tunnel/.test(layer.id))
            layer.paint = {
              ...layer.paint,
              "line-color": /motorway|trunk|primary/.test(layer.id)
                ? "#e4ddbd"
                : /casing/.test(layer.id)
                  ? "#a0a8b6"
                  : "#e1e3e5",
            };
          if (layer.type === "symbol") {
            if (/housenumber|aeroway/.test(layer.id))
              layer.layout = { ...layer.layout, visibility: "none" };
            layer.paint = {
              ...layer.paint,
              "text-color": "#4e5868",
              "text-halo-color": "#b3bbc8",
              "text-halo-width": 1.5,
            };
          }
        }
        if (disposed || !container.current) return;
        maplibregl.setWorkerUrl("/maplibre-worker.mjs");
        const instance = new maplibregl.Map({
          container: container.current,
          style,
          center: [121.047, 14.5515],
          zoom: 15.2,
          pitch: 0,
          bearing: -16,
          attributionControl: { compact: true },
          pixelRatio: window.matchMedia("(pointer: coarse)").matches
            ? Math.min(window.devicePixelRatio, 1.5)
            : undefined,
        });
        const fallbackIcon = {
          width: 16,
          height: 16,
          data: new Uint8Array(16 * 16 * 4),
        };
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const radius = Math.hypot(x - 7.5, y - 7.5);
            if (radius <= 6) {
              fallbackIcon.data.set(
                radius <= 4 ? [78, 88, 104, 255] : [255, 250, 244, 255],
                (y * 16 + x) * 4,
              );
            }
          }
        }
        instance.setMissingStyleImageResolver((id) => {
          if (!instance.hasImage(id)) instance.addImage(id, fallbackIcon);
        });
        map.current = instance;
        instance.addControl(
          new maplibregl.ScaleControl({ maxWidth: 70, unit: "metric" }),
          "bottom-left",
        );
        instance.on("load", () => setLoadedMap(instance));
        instance.on("rotate", () => setBearing(instance.getBearing()));
        instance.on("error", () => {
          if (!instance.isStyleLoaded()) setFailed(true);
        });
        instance.on("click", (e) => {
          if (pickingRef.current) {
            const location = mapLocation(instance, e);
            onPickRef.current?.(
              location.latitude,
              location.longitude,
              location.name,
            );
          }
        });
      } catch (e) {
        if (
          !disposed &&
          !(e instanceof DOMException && e.name === "AbortError")
        )
          setFailed(true);
      }
    }
    void init();
    return () => {
      disposed = true;
      controller.abort();
      map.current?.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const players = playerMarkers.current;
    const questsMap = questMarkers.current;
    return () => {
      players.forEach(({ marker }) => marker.remove());
      players.clear();
      questsMap.forEach(({ marker }) => marker.remove());
      questsMap.clear();
    };
  }, [loadedMap]);
  useEffect(() => {
    const markers = playerMarkers.current;
    if (!loadedMap || !showPlayers) {
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      return;
    }
    const visibleIds = new Set<string>();
    for (const person of profiles) {
      if (
        !person.sharing_location ||
        person.latitude == null ||
        person.longitude == null ||
        (!demo &&
          (!person.location_updated_at ||
            Date.now() - Date.parse(person.location_updated_at) > 300000))
      )
        continue;
      visibleIds.add(person.id);
      const label = person.name;
      const className = `player-marker ${person.role === "dispatcher" ? "pink" : "blue"}`;
      const icon = { text: person.name.slice(0, 1).toUpperCase() };
      const existing = markers.get(person.id);
      if (existing) {
        updateMapPin(existing.element, { label, className, icon });
        const current = existing.marker.getLngLat();
        if (
          current.lng !== person.longitude ||
          current.lat !== person.latitude
        ) {
          existing.marker.setLngLat([person.longitude, person.latitude]);
        }
      } else {
        const element = createMapPin(label, icon, className, false, false);
        const marker = new maplibregl.Marker({ element, anchor: "bottom" })
          .setLngLat([person.longitude, person.latitude])
          .addTo(loadedMap);
        markers.set(person.id, { marker, element });
      }
    }
    for (const [id, entry] of markers) {
      if (!visibleIds.has(id)) {
        entry.marker.remove();
        markers.delete(id);
      }
    }
  }, [demo, loadedMap, profiles, showPlayers]);
  useEffect(() => {
    const markers = questMarkers.current;
    if (!loadedMap || !showQuests) {
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      return;
    }
    const visibleIds = new Set<string>();
    for (const quest of quests) {
      if (
        quest.status === "completed" ||
        quest.latitude == null ||
        quest.longitude == null
      )
        continue;
      visibleIds.add(quest.id);
      const existing = markers.get(quest.id);
      if (existing) {
        existing.quest = quest;
        updateMapPin(existing.element, { label: quest.title });
        const current = existing.marker.getLngLat();
        if (
          current.lng !== quest.longitude ||
          current.lat !== quest.latitude
        ) {
          existing.marker.setLngLat([quest.longitude, quest.latitude]);
        }
      } else {
        const element = createMapPin(
          quest.title,
          { icon: "flag" },
          "quest-marker",
        );
        const entry = {
          marker: null! as maplibregl.Marker,
          element,
          quest,
        };
        element.addEventListener("click", (event) => {
          event.stopPropagation();
          if (!pickingRef.current) onSelectRef.current(entry.quest);
        });
        entry.marker = new maplibregl.Marker({ element, anchor: "bottom" })
          .setLngLat([quest.longitude, quest.latitude])
          .addTo(loadedMap);
        markers.set(quest.id, entry);
      }
    }
    for (const [id, entry] of markers) {
      if (!visibleIds.has(id)) {
        entry.marker.remove();
        markers.delete(id);
      }
    }
  }, [loadedMap, quests, showQuests]);
  useEffect(() => {
    for (const [id, { element }] of questMarkers.current) {
      element.classList.toggle("selected", id === selected);
    }
  }, [loadedMap, quests, showQuests, selected]);
  useEffect(() => {
    const m = loadedMap;
    if (!m || !demo) return;
    // The dotted demo line illustrates a mission and uses sample coordinates.
    const active = quests.find((q) => q.id === selected);
    const you = profiles.find((p) => p.id !== active?.created_by);
    const routeId = "quest-route";
    if (m.getLayer(routeId)) m.removeLayer(routeId);
    if (m.getSource(routeId)) m.removeSource(routeId);
    if (
      showQuests &&
      showPlayers &&
      active?.longitude != null &&
      active.latitude != null &&
      you?.longitude != null &&
      you.latitude != null
    ) {
      m.addSource(routeId, {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [
              [you.longitude, you.latitude],
              [you.longitude, active.latitude - 0.0004],
              [active.longitude, active.latitude - 0.0004],
              [active.longitude, active.latitude],
            ],
          },
        },
      });
      m.addLayer({
        id: routeId,
        type: "line",
        source: routeId,
        paint: {
          "line-color": "#ed94b3",
          "line-width": 5,
          "line-dasharray": [1, 1.1],
        },
      });
    }
  }, [demo, loadedMap, profiles, quests, selected, showQuests, showPlayers]);
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded) return;
    const valid = profiles.filter(
      (p) =>
        p.longitude != null &&
        p.latitude != null &&
        p.sharing_location &&
        (demo ||
          (!!p.location_updated_at &&
            Date.now() - Date.parse(p.location_updated_at) < 300000)),
    );
    const worldKey = demo ? "demo" : profiles[0]?.couple_id;
    if (valid.length && centeredWorld.current !== worldKey) {
      centeredWorld.current = worldKey || null;
      const bounds = new maplibregl.LngLatBounds();
      valid.forEach((p) => bounds.extend([p.longitude!, p.latitude!]));
      if (demo) {
        for (const quest of demoQuests) {
          if (
            quest.status !== "completed" &&
            quest.longitude != null &&
            quest.latitude != null
          ) {
            bounds.extend([quest.longitude, quest.latitude]);
          }
        }
      }
      m.fitBounds(bounds, {
        padding: demo ? { top: 100, bottom: 75, left: 44, right: 70 } : 110,
        maxZoom: 15,
        duration: 1200,
      });
    }
  }, [loaded, profiles, demo]);
  useEffect(() => {
    if (mapFocus && loaded) map.current?.flyTo({ center: mapFocus, zoom: 16 });
  }, [mapFocus, loaded]);
  const recenter = () => {
    const valid = profiles.filter(
      (p) =>
        p.longitude != null &&
        p.latitude != null &&
        (demo ||
          (p.sharing_location &&
            !!p.location_updated_at &&
            Date.now() - Date.parse(p.location_updated_at) < 300000)),
    );
    if (valid.length) {
      const bounds = new maplibregl.LngLatBounds();
      valid.forEach((p) => bounds.extend([p.longitude!, p.latitude!]));
      map.current?.fitBounds(bounds, {
        padding: 110,
        maxZoom: 15,
        duration: 900,
      });
    } else
      map.current?.flyTo({
        center: [121.047, 14.5515],
        zoom: 15.2,
        bearing: -16,
      });
  };
  return (
    <div className={`world-map ${picking ? "picking" : ""}`}>
      <div className="map-canvas" ref={container} />
      {!loaded && !failed && (
        <div className="map-loading">
          <LoaderCircle className="spin" size={22} />
          <span>Loading your little world…</span>
        </div>
      )}
      {failed && !loaded && (
        <div className="map-loading map-error">
          <MapPin size={30} />
          <b>The map is taking a detour.</b>
          <span>
            Check your connection, then reload. Your quests are still here.
          </span>
          <button
            className="button small"
            onClick={() => window.location.reload()}
          >
            Reload map
          </button>
        </div>
      )}
      <button
        type="button"
        className="compass"
        aria-label="Reset map orientation to north"
        title="Reset north"
        onClick={() => map.current?.easeTo({ bearing: 0, pitch: 0 })}
      >
        <span>N</span>
        <Navigation
          size={22}
          fill="currentColor"
          style={{ transform: `rotate(${-bearing - 45}deg)` }}
        />
      </button>
      <div className="map-controls">
        <button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>
          <Plus size={19} />
        </button>
        <button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>
          <Minus size={19} />
        </button>
        <span />
        <button aria-label="Recenter map" onClick={recenter}>
          <LocateFixed size={19} />
        </button>
      </div>
      {mapCard &&
        showQuests &&
        loadedMap &&
        !picking &&
        mapCard.quest.latitude != null &&
        mapCard.quest.longitude != null && (
          <MapCard
            map={loadedMap}
            latitude={mapCard.quest.latitude}
            longitude={mapCard.quest.longitude}
            title={mapCard.quest.title}
            subtitle={mapCard.quest.status.replace("_", " ")}
            initial={mapCard.initial}
            onClose={mapCard.onClose}
          >
            {mapCard.content}
          </MapCard>
        )}
      {!picking &&
        desktopPanels &&
        createPortal(
          <div className="desktop-quests-panel">
            <section id="desktop-quests-panel" aria-label="Quests">
              {questPanel}
            </section>
            {plansPanel}
          </div>,
          desktopPanelTarget!,
        )}
      <div
        className="map-bottom-dock"
        hidden={picking}
        style={picking ? { display: "none" } : undefined}
        onKeyDown={(event) => {
          if (event.key === "Escape" && panel === "filters") {
            setPanel(null);
            filtersButton.current?.focus();
          }
        }}
      >
          <div className="map-dock-tabs" role="group" aria-label="Map panels">
            <button
              aria-label="Current mission"
              title={missionPanel ? "Current mission" : "No current mission"}
              disabled={!missionPanel}
              aria-expanded={panel === "mission" && !!missionPanel}
              aria-controls="map-current-mission-panel"
              onClick={() => setPanel(panel === "mission" ? null : "mission")}
            >
              <Target size={18} />
            </button>
            <button
              className="mobile-list-control"
              aria-label="Quests"
              title="Quests"
              aria-expanded={panel === "quests"}
              aria-controls="map-quests-panel"
              onClick={() => setPanel(panel === "quests" ? null : "quests")}
            >
              <Flag size={18} />
            </button>
            {plansPanel && (
              <button
                className="mobile-list-control"
                aria-label="Map date plans"
                title="Planned dates"
                aria-expanded={panel === "plans"}
                aria-controls="map-planned-dates-panel"
                onClick={() => setPanel(panel === "plans" ? null : "plans")}
              >
                <CalendarDays size={18} />
              </button>
            )}
            {savedPlaces && (
              <button
                className="mobile-list-control"
                aria-label="Our places"
                title="Place list"
                aria-expanded={panel === "places"}
                aria-controls="map-places-panel"
                onClick={() => setPanel(panel === "places" ? null : "places")}
              >
                <Bookmark size={18} />
              </button>
            )}
            <button
              ref={filtersButton}
              className={hasFilters ? "map-filters-active" : undefined}
              aria-label="Map filters"
              title={hasFilters ? "Map filters (active)" : "Map filters"}
              aria-expanded={panel === "filters"}
              aria-controls="map-filters-panel"
              onClick={() => {
                if (panel !== "filters") {
                  loadedMap
                    ?.getContainer()
                    .dispatchEvent(new Event("sidequest:close-map-card"));
                }
                setPanel(panel === "filters" ? null : "filters");
              }}
            >
              <SlidersHorizontal size={18} />
            </button>
          </div>
          <section
            className="map-drawer map-filters-drawer"
            id="map-filters-panel"
            aria-labelledby="map-filters-heading"
            hidden={panel !== "filters"}
          >
            <div className="map-filters-heading">
              <h2 id="map-filters-heading">Map filters</h2>
              {hasFilters && (
                <button type="button" onClick={resetFilters}>
                  Reset filters
                </button>
              )}
            </div>
            <div className="map-filter-options">
              <label>
                <input
                  type="checkbox"
                  checked={showQuests}
                  onChange={(event) =>
                    setFilter("quests", event.target.checked)
                  }
                />
                <Flag size={15} />
                Quests
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={showPlayers}
                  onChange={(event) =>
                    setFilter("players", event.target.checked)
                  }
                />
                <Users size={15} />
                Player locations
              </label>
            </div>
            {savedPlaces && (
              <fieldset className="map-place-filters">
                <legend>Saved places</legend>
                <div className="map-filter-options">
                  <label className="map-filter-all-places">
                    <input
                      type="checkbox"
                      checked={filters.places}
                      onChange={(event) =>
                        setFilter("places", event.target.checked)
                      }
                    />
                    Show saved places
                  </label>
                  {placeFilterKinds.map((kind) => {
                    const Icon = placeIcons[kind];
                    return (
                      <label key={kind}>
                        <input
                          type="checkbox"
                          checked={filters.places && filters[kind]}
                          disabled={!filters.places}
                          onChange={(event) =>
                            setFilter(kind, event.target.checked)
                          }
                        />
                        <span className={`place-icon place-${kind}`}>
                          <Icon size={13} />
                        </span>
                        {placeFilterLabels[kind]}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </section>
          <div
            className="map-drawer mission-drawer"
            id="map-current-mission-panel"
            role="region"
            aria-label="Current mission"
            hidden={panel !== "mission" || !missionPanel}
          >
            {missionPanel}
          </div>
          <div
            className="map-drawer"
            id="map-quests-panel"
            hidden={desktopPanels || panel !== "quests"}
          >
            {!desktopPanels && (
              <section aria-label="Quests">{questPanel}</section>
            )}
          </div>
          {!desktopPanels && plansPanel && (
            <div
              className="map-drawer"
              id="map-planned-dates-panel"
              hidden={panel !== "plans"}
            >
              {plansPanel}
            </div>
          )}
          {savedPlaces && (
            <MapPlaces
              {...savedPlaces}
              map={loadedMap}
              desktopPanelTarget={desktopPanels ? desktopPanelTarget : null}
              expanded={panel === "places"}
              onExpand={() => setPanel("places")}
              filters={filters}
              onShowPins={(visible) => setFilter("places", visible)}
              onRevealPlace={revealOnMap}
              questPicking={picking}
            />
          )}
        </div>
      {picking && (
        <div className="pick-instruction">
          <MapPin size={16} /> Click anywhere on the map to place your quest
        </div>
      )}
    </div>
  );
}
