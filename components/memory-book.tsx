"use client";
import { useState } from "react";
import { Camera, MapPin, Plus, Pencil, Trash2 } from "lucide-react";
import type { Place, PlaceInput, Quest } from "@/lib/types";
import { GoogleMapsLink } from "./google-maps-link";
import Modal from "./modal";
import PlaceSearch from "./place-search";
import { PhotoGallery, PhotoPicker } from "./photos";
import { formatDate, today } from "@/lib/dates";
import { placeLocationQuery } from "@/lib/google-maps";
import OptionalDate from "./optional-date";

export type MemoryDraft = {
  place?: Place;
  quest?: Quest;
  kind?: "plan" | "memory";
} | null;
export function MemoryEditor({
  draft,
  save,
  onRemove,
  searchCenter,
  onClose,
}: {
  draft: Exclude<MemoryDraft, null>;
  save: (input: PlaceInput, id?: string, files?: File[]) => Promise<void>;
  onRemove?: (id: string) => Promise<void>;
  searchCenter?: { latitude: number; longitude: number };
  onClose: () => void;
}) {
  const { place, quest, kind = "memory" } = draft;
  const isPlan = kind === "plan";
  const [form, setForm] = useState<PlaceInput>({
    kind,
    title: place?.title || quest?.title || "",
    note: place?.note || "",
    occurred_on: isPlan
      ? (place?.occurred_on ?? null)
      : place?.occurred_on || today(quest?.completed_at ?? undefined),
    latitude: place?.latitude ?? quest?.latitude ?? null,
    longitude: place?.longitude ?? quest?.longitude ?? null,
    location_name: place?.location_name || quest?.location_name || "",
    maps_url: place?.maps_url ?? quest?.maps_url,
    photos: place?.photos || [],
    quest_id: place?.quest_id || quest?.id || null,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  return (
    <Modal
      title={
        isPlan
          ? place
            ? "Edit planned date"
            : "Plan a date"
          : place?.kind === "memory"
            ? "Edit memory"
            : "Log a date"
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="stacked-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await save(form, place?.id, files);
            onClose();
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Could not save this record.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Title
          <input
            required
            maxLength={80}
            value={form.title}
            onChange={(event) =>
              setForm({ ...form, title: event.target.value })
            }
          />
        </label>
        {isPlan ? (
          <OptionalDate
            value={form.occurred_on}
            onChange={(occurred_on) => setForm({ ...form, occurred_on })}
          />
        ) : (
          <label>
            Date
            <input
              type="date"
              required
              value={form.occurred_on || ""}
              onChange={(event) =>
                setForm({ ...form, occurred_on: event.target.value })
              }
            />
          </label>
        )}
        <label>
          Notes <span>(optional)</span>
          <textarea
            maxLength={500}
            value={form.note}
            onChange={(event) => setForm({ ...form, note: event.target.value })}
          />
        </label>
        <PlaceSearch
          center={searchCenter}
          mapsLink={form.maps_url}
          onLinkChange={(link) =>
            setForm({
              ...form,
              maps_url: link?.url ?? null,
              location_name: link?.name.slice(0, 200) || form.location_name,
              latitude: link?.latitude ?? form.latitude,
              longitude: link?.longitude ?? form.longitude,
            })
          }
          onSelect={(result) =>
            setForm({
              ...form,
              location_name: result.name.slice(0, 200),
              latitude: result.latitude,
              longitude: result.longitude,
            })
          }
        />
        <label>
          Location <span>(optional)</span>
          <input
            maxLength={200}
            value={form.location_name}
            onChange={(event) =>
              setForm({ ...form, location_name: event.target.value })
            }
          />
        </label>
        <PhotoGallery
          paths={form.photos}
          title={form.title || "Memory"}
          onRemove={(path) =>
            setForm({
              ...form,
              photos: form.photos?.filter((item) => item !== path),
            })
          }
        />
        <PhotoPicker
          files={files}
          existingCount={form.photos?.length}
          onChange={setFiles}
          disabled={busy}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <footer className="detail-actions">
          <button className="button small" disabled={busy}>
            {busy ? "Saving…" : isPlan ? "Save plan" : "Save memory"}
          </button>
          {place && onRemove && !confirmRemove && (
            <button
              type="button"
              className="button small secondary"
              disabled={busy}
              onClick={() => setConfirmRemove(true)}
            >
              <Trash2 size={14} />
              {isPlan ? "Delete plan" : "Delete memory"}
            </button>
          )}
        </footer>
        {place && onRemove && confirmRemove && (
          <div className="quest-delete-confirm">
            <p>Remove from your shared world?</p>
            <div className="detail-actions">
              <button
                type="button"
                className="button small secondary"
                disabled={busy}
                onClick={() => setConfirmRemove(false)}
              >
                Keep
              </button>
              <button
                type="button"
                className="button small"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await onRemove(place.id);
                    onClose();
                  } catch (removeError) {
                    setError(
                      removeError instanceof Error
                        ? removeError.message
                        : "Could not remove this record.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

export default function MemoryBook({
  places,
  quests,
  loadError,
  onEdit,
}: {
  places: Place[];
  quests: Quest[];
  loadError: string;
  onEdit: (draft: Exclude<MemoryDraft, null>) => void;
}) {
  const memories = places.filter((place) => place.kind === "memory");
  const linked = new Set(memories.map((place) => place.quest_id));
  const entries = [
    ...memories.map((place) => ({
      id: place.id,
      title: place.title,
      date: place.occurred_on || "",
      place,
      quest: undefined as Quest | undefined,
    })),
    ...quests
      .filter((quest) => quest.status === "completed" && !linked.has(quest.id))
      .map((quest) => ({
        id: quest.id,
        title: quest.title,
        date: quest.completed_at ? today(quest.completed_at) : "",
        place: undefined as Place | undefined,
        quest,
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section className="memory-book" aria-label="Memories">
      <header className="memory-toolbar">
        <p>Past dates, completed quests, and moments you’ve saved.</p>
        <button className="button small" onClick={() => onEdit({})}>
          <Plus size={15} /> Log a date
        </button>
      </header>
      {loadError && <p role="alert">{loadError}</p>}
      <div className="memory-grid">
        {entries.map((entry) => {
          const location = entry.place ?? entry.quest;
          return (
            <article className="memory-card" key={entry.id}>
              <PhotoGallery paths={entry.place?.photos} title={entry.title} />
              <div className="memory-card-info">
                {entry.date ? (
                  <time className="record-date" dateTime={entry.date}>
                    {formatDate(entry.date, "medium")}
                  </time>
                ) : (
                  <span className="record-date">Date not recorded</span>
                )}
                <h2>{entry.title}</h2>
                {entry.place?.note && <p>{entry.place.note}</p>}
                {(entry.place?.location_name || entry.quest?.location_name) && (
                  <p className="memory-location">
                    <MapPin size={14} />
                    {entry.place?.location_name || entry.quest?.location_name}
                  </p>
                )}
              </div>
              <footer className="detail-actions">
                <GoogleMapsLink
                  url={location?.maps_url}
                  query={location && placeLocationQuery(location)}
                />
                <button
                  className="button small secondary"
                  onClick={() =>
                    onEdit({ place: entry.place, quest: entry.quest })
                  }
                >
                  <Pencil size={14} />
                  {entry.place ? "Edit record" : "Add a record"}
                </button>
              </footer>
            </article>
          );
        })}
      </div>
      {!entries.length && (
        <div className="empty-state">
          <Camera size={26} />
          <h3>No memories yet.</h3>
          <p>Log a date or save a memory from the map.</p>
        </div>
      )}
    </section>
  );
}
