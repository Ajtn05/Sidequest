import type { Map, MapMouseEvent } from "maplibre-gl";
import type { Quest } from "./types";

export function questLocationLabel(quest: Quest) {
  if (quest.location_name) return quest.location_name;
  if (quest.maps_url) return "Google Maps location";
  if (quest.latitude != null && quest.longitude != null)
    return "Pinned location";
  return "Anywhere";
}

// A label may sit beside its POI. Save the establishment's coordinates.
export function mapLocation(map: Map, event: MapMouseEvent) {
  const poi = map
    .queryRenderedFeatures(event.point)
    .find(
      (feature) => feature.sourceLayer === "poi" && feature.properties?.name,
    );
  const coordinates =
    poi?.geometry.type === "Point"
      ? poi.geometry.coordinates
      : [event.lngLat.wrap().lng, event.lngLat.lat];
  return {
    longitude: coordinates[0],
    latitude: coordinates[1],
    name: String(poi?.properties?.name || ""),
  };
}
