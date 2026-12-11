"use client";

import { ArrowUpRight, CalendarDays, MapPin, Pencil, Plus } from "lucide-react";
import type { Place } from "@/lib/types";
import { GoogleMapsLink } from "./google-maps-link";
import { formatDate, sortedPlans } from "@/lib/dates";
import { placeLocationQuery } from "@/lib/google-maps";
import type { MemoryDraft } from "./memory-book";

export function MapPlannedDates({
  plans,
  loadError,
  onCreate,
  onEdit,
}: {
  plans: Place[];
  loadError: string;
  onCreate: () => void;
  onEdit: (draft: NonNullable<MemoryDraft>) => void;
}) {
  return (
    <section className="map-plans-section" aria-labelledby="map-plans-heading">
      <div className="section-toolbar">
        <h2 id="map-plans-heading">
          Planned dates <span aria-hidden="true">{plans.length}</span>
        </h2>
        <button className="button small secondary" onClick={onCreate}>
          <CalendarDays size={15} /> Plan a date
        </button>
      </div>
      {loadError ? (
        <p role="alert">{loadError}</p>
      ) : plans.length ? (
        <ul className="map-plan-list">
          {plans.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                onClick={() => onEdit({ place, kind: "plan" })}
              >
                <CalendarDays size={16} />
                <span>
                  <strong>{place.title}</strong>
                  {place.occurred_on ? (
                    <time dateTime={place.occurred_on}>
                      {formatDate(place.occurred_on, "medium")}
                    </time>
                  ) : (
                    <small>Date undecided</small>
                  )}
                </span>
                <ArrowUpRight size={15} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No dates planned yet.</p>
      )}
    </section>
  );
}

export default function PlannedDates({
  places,
  loadError,
  onEdit,
  onShowMap,
  onLog,
}: {
  places: Place[];
  loadError: string;
  onEdit: (draft: NonNullable<MemoryDraft>) => void;
  onShowMap: (place: Place) => void;
  onLog: (place: Place) => void;
}) {
  const plans = sortedPlans(places);

  return (
    <section aria-label="Planned dates">
      <header className="memory-toolbar">
        <button
          className="button small"
          onClick={() => onEdit({ kind: "plan" })}
        >
          <Plus size={15} /> Plan a date
        </button>
      </header>
      {loadError && <p role="alert">{loadError}</p>}
      <div className="memory-grid">
        {plans.map((place) => (
          <article className="memory-card" key={place.id}>
            <div className="memory-card-info">
              {place.occurred_on ? (
                <time className="record-date" dateTime={place.occurred_on}>
                  {formatDate(place.occurred_on, "long")}
                </time>
              ) : (
                <p className="record-date">Date undecided</p>
              )}
              <h2>{place.title}</h2>
              {place.location_name && (
                <p className="memory-location">
                  <MapPin size={14} />
                  {place.location_name}
                </p>
              )}
              {place.note && <p>{place.note}</p>}
            </div>
            <footer className="detail-actions">
              <button
                className="button small secondary"
                onClick={() => onEdit({ place, kind: "plan" })}
              >
                <Pencil size={14} /> Edit plan
              </button>
              {place.latitude != null && place.longitude != null && (
                <button
                  className="button small secondary"
                  onClick={() => onShowMap(place)}
                >
                  <MapPin size={14} /> Show on map
                </button>
              )}
              <GoogleMapsLink
                url={place.maps_url}
                query={placeLocationQuery(place)}
              />
              <button className="button small" onClick={() => onLog(place)}>
                Log this date
              </button>
            </footer>
          </article>
        ))}
      </div>
      {!loadError && !plans.length && (
        <div className="empty-state">
          <CalendarDays size={26} />
          <h3>No dates planned</h3>
        </div>
      )}
    </section>
  );
}
