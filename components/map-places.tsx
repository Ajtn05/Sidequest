"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Marker,
  type Map as WorldMap,
  type MapMouseEvent,
  type LngLat,
} from "maplibre-gl";
import {
  Heart,
  Lightbulb,
  Camera,
  CalendarDays,
  MapPin,
  Pencil,
  Plus,
  ChevronRight,
} from "lucide-react";
import { placeKinds, type Place, type PlaceInput } from "@/lib/types";
import type { MapFilters } from "@/lib/use-map-filters";
import { GoogleMapsLink } from "./google-maps-link";
import Modal from "./modal";
import MapCard from "./map-card";
import {
  createMapPin,
  updateMapPin,
  type MapPinIconName,
} from "@/lib/map-pin";
import { PhotoGallery, PhotoPicker } from "./photos";
import { formatDate, today } from "@/lib/dates";
import { placeLocationQuery } from "@/lib/google-maps";
import PlaceSearch from "./place-search";
import OptionalDate from "./optional-date";
import { mapLocation } from "@/lib/map-location";

export type PlacesProps = {
  places: Place[];
  loadError: string;
  save: (input: PlaceInput, id?: string, files?: File[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export const placeIcons = {
  favorite: Heart,
  date: Lightbulb,
  plan: CalendarDays,
  memory: Camera,
};
const placePinIcons: Record<Place["kind"], MapPinIconName> = {
  favorite: "heart",
  date: "lightbulb",
  plan: "calendar",
  memory: "camera",
};
const blank: PlaceInput = {
  kind: "favorite",
  title: "",
  note: "",
  latitude: null,
  longitude: null,
};

export default function MapPlaces({
  map,
  places,
  save,
  remove,
  loadError,
  expanded,
  onExpand,
  desktopPanelTarget,
  filters,
  onShowPins,
  onRevealPlace,
  questPicking,
}: PlacesProps & {
  desktopPanelTarget: HTMLDivElement | null;
  map: WorldMap | null;
  expanded: boolean;
  onExpand: () => void;
  filters: MapFilters;
  onShowPins: (visible: boolean) => void;
  onRevealPlace: (kind: Place["kind"]) => void;
  questPicking?: boolean;
}) {
  const [allPlaces, setAllPlaces] = useState(false);
  const [listKind, setListKind] = useState<Place["kind"] | "all">("all");
  const [view, setView] = useState<
    "closed" | "list" | "detail" | "edit" | "pick"
  >("closed");
  const picking = view === "pick";
  const [context, setContext] = useState<{
    x: number;
    y: number;
    latitude: number;
    longitude: number;
    name: string;
  } | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<string>();
  const [mapDetail, setMapDetail] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState(blank);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const selected = places.find((p) => p.id === id);
  const selectedPin = view === "detail" ? id : undefined;
  const placeMarkers = useRef(
    new Map<string, { marker: Marker; element: HTMLElement }>(),
  );
  const {
    places: showPlaces,
    favorite: showFavorite,
    date: showDate,
    plan: showPlan,
    memory: showMemory,
  } = filters;
  const listedPlaces =
    listKind === "all"
      ? places
      : places.filter((place) => place.kind === listKind);
  const close = useCallback(() => {
    if (!busy) setView("closed");
  }, [busy]);
  const showDetail = useCallback((id: string, onMap = false) => {
    setMapDetail(onMap);
    setContext(null);
    setId(id);
    setError("");
    setConfirmRemove(false);
    setView("detail");
  }, []);
  const pick = useCallback((point: LngLat) => {
    setDraft((prev) => ({
      ...prev,
      latitude: point.lat,
      longitude: point.wrap().lng,
    }));
    setView("edit");
  }, []);
  useEffect(() => {
    if (!map || questPicking || (view !== "closed" && view !== "list")) return;
    const open = (event: MapMouseEvent) => {
      event.originalEvent.preventDefault();
      setContext({
        x: Math.max(
          8,
          Math.min(event.point.x, map.getContainer().clientWidth - 208),
        ),
        y: Math.max(
          8,
          Math.min(event.point.y, map.getContainer().clientHeight - 220),
        ),
        ...mapLocation(map, event),
      });
    };
    const click = (event: MapMouseEvent) => {
      if (mapLocation(map, event).name) open(event);
      else setContext(null);
    };
    const dismiss = () => setContext(null);
    map.on("contextmenu", open);
    map.on("click", click);
    map.on("movestart", dismiss);
    return () => {
      map.off("contextmenu", open);
      map.off("click", click);
      map.off("movestart", dismiss);
    };
  }, [map, questPicking, view]);

  useEffect(() => {
    if (!context) return;
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setContext(null);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setContext(null);
        map?.getCanvas().focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keydown);
    };
  }, [context, map]);

  useEffect(() => {
    if (!map || view !== "pick") return;
    const click = (event: MapMouseEvent) => {
      const location = mapLocation(map, event);
      setDraft((prev) => ({
        ...prev,
        title: prev.title || location.name.slice(0, 80),
        latitude: location.latitude,
        longitude: location.longitude,
      }));
      setView("edit");
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setView("edit");
    };
    map.on("click", click);
    document.addEventListener("keydown", escape);
    return () => {
      map.off("click", click);
      document.removeEventListener("keydown", escape);
    };
  }, [map, view]);

  useEffect(() => {
    const markers = placeMarkers.current;
    return () => {
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
    };
  }, [map]);

  useEffect(() => {
    const markers = placeMarkers.current;
    if (!map || !showPlaces || picking) {
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      return;
    }
    const kindVisible: Record<Place["kind"], boolean> = {
      favorite: showFavorite,
      date: showDate,
      plan: showPlan,
      memory: showMemory,
    };
    const visibleIds = new Set<string>();
    for (const place of places) {
      if (
        !kindVisible[place.kind] ||
        place.latitude == null ||
        place.longitude == null
      )
        continue;
      visibleIds.add(place.id);
      const label = placeKinds[place.kind] + " · " + place.title;
      const className = "place-marker place-" + place.kind;
      const icon = { icon: placePinIcons[place.kind] } as const;
      const existing = markers.get(place.id);
      if (existing) {
        updateMapPin(existing.element, { label, className, icon });
        const current = existing.marker.getLngLat();
        if (current.lng !== place.longitude || current.lat !== place.latitude) {
          existing.marker.setLngLat([place.longitude, place.latitude]);
        }
      } else {
        const element = createMapPin(label, icon, className);
        const placeId = place.id;
        element.addEventListener("click", (e) => {
          e.stopPropagation();
          showDetail(placeId, true);
        });
        const marker = new Marker({ element, anchor: "bottom" })
          .setLngLat([place.longitude, place.latitude])
          .addTo(map);
        markers.set(place.id, { marker, element });
      }
    }
    for (const [placeId, entry] of markers) {
      if (!visibleIds.has(placeId)) {
        entry.marker.remove();
        markers.delete(placeId);
      }
    }
  }, [
    map,
    places,
    showPlaces,
    showFavorite,
    showDate,
    showPlan,
    showMemory,
    showDetail,
    picking,
  ]);
  useEffect(() => {
    for (const [placeId, { element }] of placeMarkers.current) {
      element.classList.toggle("selected", placeId === selectedPin);
    }
  }, [
    map,
    places,
    showPlaces,
    showFavorite,
    showDate,
    showPlan,
    showMemory,
    picking,
    selectedPin,
  ]);

  function edit(place?: Place) {
    setError("");
    setFiles([]);
    setMapDetail(false);
    setId(place?.id);
    setDraft(
      place
        ? {
            kind: place.kind,
            title: place.title,
            note: place.note,
            latitude: place.latitude,
            longitude: place.longitude,
            photos: place.photos || [],
            occurred_on: place.occurred_on || null,
            location_name: place.location_name || "",
            maps_url: place.maps_url,
            quest_id: place.quest_id || null,
          }
        : blank,
    );
    setView("edit");
  }

  async function submit(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setView("list");
      onExpand();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (view === "pick" && map)
    return createPortal(
      <div className="place-position">
        <span>
          <MapPin size={15} /> Tap your spot on the map
        </span>
        <button onClick={() => map && pick(map.getCenter())}>
          Use map center
        </button>
        <button onClick={() => setView("edit")}>Cancel</button>
      </div>,
      map.getContainer().parentElement!,
    );

  const editing = view === "edit";
  const detailContent = selected && (
    <div className="place-detail">
      <div className="detail-info">
        {selected.occurred_on && (
          <p className="record-date">{formatDate(selected.occurred_on)}</p>
        )}
        {selected.location_name && (
          <p className="memory-location">
            <MapPin size={14} />
            {selected.location_name}
          </p>
        )}
        {selected.note && <p className="place-note">{selected.note}</p>}
        <PhotoGallery paths={selected.photos} title={selected.title} />
        {selected.latitude == null && !selected.maps_url && (
          <p className="memory-location">Location undecided</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <footer className="detail-actions">
        {selected.kind === "date" && (
          <button
            className="button small"
            onClick={() =>
              edit({
                ...selected,
                kind: "plan",
                occurred_on: selected.occurred_on ?? null,
              })
            }
          >
            Make a plan
          </button>
        )}
        {(selected.kind === "date" || selected.kind === "plan") && (
          <button
            className="button small"
            onClick={() =>
              edit({ ...selected, kind: "memory", occurred_on: today() })
            }
          >
            Log this date
          </button>
        )}
        {selected.latitude != null &&
          selected.longitude != null &&
          !mapDetail && (
            <button
              className="button small secondary"
              disabled={!map}
              onClick={() => {
                onRevealPlace(selected.kind);
                map?.flyTo({
                  center: [selected.longitude!, selected.latitude!],
                  zoom: 16,
                });
                close();
              }}
            >
              <MapPin size={15} /> Show on map
            </button>
          )}
        <GoogleMapsLink
          url={selected.maps_url}
          query={placeLocationQuery(selected)}
        />
        <button
          className="button small secondary"
          disabled={busy}
          onClick={() => edit(selected)}
        >
          <Pencil size={15} /> Edit place
        </button>
        {confirmRemove ? (
          <div className="place-actions">
            <span>Remove from your shared places?</span>
            <button
              disabled={busy}
              onClick={() => void submit(() => remove(selected.id))}
            >
              Remove
            </button>
            <button disabled={busy} onClick={() => setConfirmRemove(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button
            className="place-remove-link"
            onClick={() => setConfirmRemove(true)}
          >
            Remove place
          </button>
        )}
      </footer>
    </div>
  );
  const placeList = (
    <section
      className={desktopPanelTarget ? "desktop-places-panel" : "map-drawer"}
      id="map-places-panel"
      role="region"
      aria-label="Our places"
      hidden={!!questPicking || (!desktopPanelTarget && !expanded)}
    >
      <>
        <div className="recent-places-heading">
          <h2>{allPlaces ? "Our places" : "Recent places"}</h2>
          {listedPlaces.length > 5 && (
            <button onClick={() => setAllPlaces(!allPlaces)}>
              {allPlaces ? "Show recent" : "Show all places"}
            </button>
          )}
        </div>
        {loadError && <p role="alert">{loadError}</p>}
        {places.length > 0 ? (
          <>
            <label className="place-kind-filter">
              <span className="sr-only">Place type</span>
              <select
                value={listKind}
                onChange={(event) =>
                  setListKind(event.target.value as typeof listKind)
                }
              >
                <option value="all">All place types</option>
                {Object.entries(placeKinds).map(([kind, label]) => (
                  <option key={kind} value={kind}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="places-visibility">
              <input
                type="checkbox"
                checked={filters.places}
                onChange={(e) => {
                  if (!e.target.checked && mapDetail) close();
                  onShowPins(e.target.checked);
                }}
              />{" "}
              Show pins on the map
            </label>
            {listedPlaces.length ? (
              <ul className="places-list">
                {(allPlaces ? listedPlaces : listedPlaces.slice(0, 5)).map(
                  (place) => {
                    const Icon = placeIcons[place.kind];
                    return (
                      <li key={place.id}>
                        <button onClick={() => showDetail(place.id)}>
                          <span className={"place-icon place-" + place.kind}>
                            <Icon size={18} />
                          </span>
                          <span>
                            <strong>{place.title}</strong>
                            <small>
                              {placeKinds[place.kind]}
                              {place.latitude == null &&
                                !place.maps_url &&
                                " · Location undecided"}
                            </small>
                          </span>
                          <ChevronRight size={16} />
                        </button>
                      </li>
                    );
                  },
                )}
              </ul>
            ) : (
              <p className="modal-description">No places of this type yet.</p>
            )}
          </>
        ) : (
          !loadError && (
            <p className="modal-description">
              Save the bench where you first kissed, your go-to café, or an idea
              for your next date.
            </p>
          )
        )}
        <button className="button small" onClick={() => edit()}>
          <Plus size={16} /> Add a place
        </button>
      </>
    </section>
  );
  return (
    <>
      {desktopPanelTarget
        ? createPortal(placeList, desktopPanelTarget)
        : placeList}
      {context &&
        !questPicking &&
        map &&
        createPortal(
          <div
            ref={menu}
            className="map-context-menu"
            role="group"
            aria-label="Save this location"
            style={{ left: context.x, top: context.y }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <strong>{context.name || "Save this location"}</strong>
            {(Object.keys(placeKinds) as (keyof typeof placeKinds)[]).map(
              (kind) => {
                const Icon = placeIcons[kind];
                return (
                  <button
                    key={kind}
                    onClick={() => {
                      setId(undefined);
                      setError("");
                      setFiles([]);
                      setMapDetail(false);
                      setDraft({
                        ...blank,
                        kind,
                        title: context.name.slice(0, 80),
                        latitude: context.latitude,
                        longitude: context.longitude,
                        occurred_on: kind === "memory" ? today() : null,
                      });
                      setContext(null);
                      setView("edit");
                    }}
                  >
                    <Icon size={15} />
                    {placeKinds[kind]}
                  </button>
                );
              },
            )}
          </div>,
          map.getContainer().parentElement!,
        )}
      {view === "detail" &&
        mapDetail &&
        !questPicking &&
        selected &&
        filters.places &&
        filters[selected.kind] &&
        map &&
        selected.latitude != null &&
        selected.longitude != null && (
          <MapCard
            map={map}
            latitude={selected.latitude}
            longitude={selected.longitude}
            title={selected.title}
            subtitle={placeKinds[selected.kind]}
            onClose={close}
          >
            {detailContent}
          </MapCard>
        )}
      {(editing || (view === "detail" && !mapDetail && selected)) &&
        createPortal(
          <Modal
            title={
              editing ? (id ? "Edit place" : "Add a place") : selected!.title
            }
            eyebrow={
              view === "detail" && selected
                ? placeKinds[selected.kind]
                : undefined
            }
            onClose={close}
          >
            {editing ? (
              <form
                className="stacked-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(() =>
                    save(
                      {
                        ...draft,
                        title: draft.title.trim(),
                        note: draft.note.trim(),
                      },
                      id,
                      files,
                    ),
                  );
                }}
              >
                <div
                  className="category-options"
                  role="group"
                  aria-label="Kind of place"
                >
                  {(Object.keys(placeKinds) as (keyof typeof placeKinds)[]).map(
                    (kind) => {
                      const Icon = placeIcons[kind];
                      return (
                        <button
                          type="button"
                          key={kind}
                          disabled={!!draft.quest_id && kind !== "memory"}
                          aria-pressed={draft.kind === kind}
                          className={draft.kind === kind ? "selected" : ""}
                          onClick={() => setDraft({ ...draft, kind })}
                        >
                          <Icon size={14} />
                          {placeKinds[kind]}
                        </button>
                      );
                    },
                  )}
                </div>
                <PlaceSearch
                  mapsLink={draft.maps_url}
                  onLinkChange={(link) =>
                    setDraft({
                      ...draft,
                      maps_url: link?.url ?? null,
                      title: draft.title || link?.name.slice(0, 80) || "",
                      location_name:
                        link?.name.slice(0, 200) || draft.location_name,
                      latitude: link?.latitude ?? draft.latitude,
                      longitude: link?.longitude ?? draft.longitude,
                    })
                  }
                  center={
                    draft.latitude != null && draft.longitude != null
                      ? { latitude: draft.latitude, longitude: draft.longitude }
                      : map
                        ? {
                            latitude: map.getCenter().lat,
                            longitude: map.getCenter().lng,
                          }
                        : undefined
                  }
                  onSelect={(place) => {
                    setDraft({
                      ...draft,
                      title: draft.title || place.name.slice(0, 80),
                      latitude: place.latitude,
                      longitude: place.longitude,
                      location_name: [place.name, place.address]
                        .filter(Boolean)
                        .join(", ")
                        .slice(0, 200),
                    });
                    map?.flyTo({
                      center: [place.longitude, place.latitude],
                      zoom: 17,
                    });
                  }}
                />
                <div>
                  <label htmlFor="place-title">Name</label>
                  <input
                    id="place-title"
                    required
                    maxLength={80}
                    value={draft.title}
                    placeholder={
                      draft.kind === "date"
                        ? "Sunday picnic for two"
                        : "Our corner of the park"
                    }
                    onChange={(e) =>
                      setDraft({ ...draft, title: e.target.value })
                    }
                  />
                </div>
                {draft.kind !== "favorite" && (
                  <OptionalDate
                    value={draft.occurred_on}
                    onChange={(occurred_on) =>
                      setDraft({ ...draft, occurred_on })
                    }
                  />
                )}
                <label>
                  Location <span>(optional)</span>
                  <input
                    maxLength={200}
                    value={draft.location_name || ""}
                    onChange={(event) =>
                      setDraft({ ...draft, location_name: event.target.value })
                    }
                  />
                </label>
                <div>
                  <label htmlFor="place-note">
                    A little note <span>(optional)</span>
                  </label>
                  <textarea
                    id="place-note"
                    maxLength={500}
                    value={draft.note}
                    onChange={(e) =>
                      setDraft({ ...draft, note: e.target.value })
                    }
                  />
                </div>
                <div>
                  <button
                    type="button"
                    className="map-pin-button"
                    disabled={!map || busy}
                    onClick={() => setView("pick")}
                  >
                    <MapPin size={15} />
                    {draft.latitude == null
                      ? "Choose a spot on the map"
                      : "Pin placed · Change spot"}
                  </button>
                  {!map ? (
                    <small>
                      The map needs to load before you can place a pin.
                    </small>
                  ) : (
                    draft.kind === "date" &&
                    draft.latitude == null && (
                      <small>You can pick a location later.</small>
                    )
                  )}
                </div>
                <PhotoGallery
                  paths={draft.photos}
                  title={draft.title || "Place"}
                  onRemove={(path) =>
                    setDraft({
                      ...draft,
                      photos: draft.photos?.filter((item) => item !== path),
                    })
                  }
                />
                <PhotoPicker
                  files={files}
                  existingCount={draft.photos?.length}
                  onChange={setFiles}
                  disabled={busy}
                />
                {error && <p role="alert">{error}</p>}
                <footer className="detail-actions">
                  <button
                    className="button small"
                    disabled={
                      busy ||
                      !draft.title.trim() ||
                      (draft.kind === "favorite" &&
                        draft.latitude == null &&
                        !draft.maps_url)
                    }
                  >
                    {busy
                      ? "Saving…"
                      : `Save ${placeKinds[draft.kind].toLowerCase()}`}
                  </button>
                </footer>
              </form>
            ) : (
              detailContent
            )}
          </Modal>,
          document.body,
        )}
    </>
  );
}
