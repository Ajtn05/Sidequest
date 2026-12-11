"use client";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import { categories, type Category } from "@/lib/types";
import Modal from "./modal";
import PlaceSearch from "./place-search";
import { QuestIcon } from "./quest-icon";

export type QuestForm = {
  title: string;
  description: string;
  category: Category;
  reward: number;
  location_name: string;
  maps_url: string | null | undefined;
  latitude: number | null;
  longitude: number | null;
};

export const emptyQuestForm: QuestForm = {
  title: "",
  description: "",
  category: "coffee",
  reward: 50,
  location_name: "",
  maps_url: undefined,
  latitude: null,
  longitude: null,
};

export default function CreateQuestModal({
  form,
  setForm,
  partnerName,
  searchCenter,
  busy,
  formError,
  setFormError,
  onSubmit,
  onPickOnMap,
  onClose,
}: {
  form: QuestForm;
  setForm: Dispatch<SetStateAction<QuestForm>>;
  partnerName?: string;
  searchCenter?: { latitude: number; longitude: number };
  busy: boolean;
  formError: string;
  setFormError: (error: string) => void;
  onSubmit: () => Promise<void>;
  onPickOnMap: () => void;
  onClose: () => void;
}) {
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Enter a title for this quest.");
      return;
    }
    if (!form.description.trim()) {
      setFormError("Add a few details for your partner.");
      return;
    }
    setFormError("");
    await onSubmit();
  }

  return (
    <Modal title="Create a quest" onClose={onClose}>
      <form className="stacked-form quest-form" onSubmit={handleSubmit}>
        <p className="quest-target">
          For <strong>{partnerName || "your partner"}</strong>
        </p>
        <div>
          <label htmlFor="quest-title">What’s the mission?</label>
          <input
            id="quest-title"
            required
            maxLength={80}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Bring her coffee"
          />
        </div>
        <div>
          <label htmlFor="quest-description">The little details</label>
          <textarea
            id="quest-description"
            required
            maxLength={500}
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Iced americano, please. You know my order ♡"
          />
        </div>
        <div>
          <label>Pick a quest type</label>
          <div className="category-options">
            {categories.map((c) => (
              <button
                type="button"
                key={c.id}
                aria-pressed={form.category === c.id}
                className={form.category === c.id ? "selected" : ""}
                onClick={() => setForm({ ...form, category: c.id })}
              >
                <QuestIcon category={c.id} size={16} />
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <PlaceSearch
            mapsLink={form.maps_url}
            onLinkChange={(link) =>
              setForm({
                ...form,
                maps_url: link?.url ?? null,
                location_name: link?.name.slice(0, 100) || form.location_name,
                latitude: link?.latitude ?? form.latitude,
                longitude: link?.longitude ?? form.longitude,
              })
            }
            center={
              form.latitude != null && form.longitude != null
                ? { latitude: form.latitude, longitude: form.longitude }
                : searchCenter
            }
            onSelect={(place) =>
              setForm({
                ...form,
                location_name: place.name.slice(0, 100),
                latitude: place.latitude,
                longitude: place.longitude,
              })
            }
          />
          <label htmlFor="quest-place">
            Where’s the adventure? <span>(optional)</span>
          </label>
          <input
            id="quest-place"
            maxLength={100}
            value={form.location_name}
            onChange={(e) =>
              setForm({ ...form, location_name: e.target.value })
            }
            placeholder="Your favorite café, our place…"
          />
          <button
            type="button"
            className="map-pin-button"
            onClick={onPickOnMap}
          >
            <MapPin size={14} />
            {form.latitude != null
              ? `Pin placed · ${form.latitude.toFixed(4)}, ${form.longitude!.toFixed(4)}`
              : "Drop a pin on the map"}
            <ArrowUpRight size={13} />
          </button>
        </div>
        <div className="reward-input">
          <div>
            <label htmlFor="quest-reward">A little extra motivation</label>
            <span>Love XP for a mission well done.</span>
          </div>
          <select
            id="quest-reward"
            value={form.reward}
            onChange={(e) =>
              setForm({ ...form, reward: Number(e.target.value) })
            }
          >
            {[25, 50, 75, 100, 150, 200, 250].map((n) => (
              <option key={n} value={n}>
                ♡ +{n} XP
              </option>
            ))}
          </select>
        </div>
        {formError && (
          <p role="alert" className="form-error">
            {formError}
          </p>
        )}
        <button type="submit" className="button full" disabled={busy}>
          {busy ? "Dispatching…" : "Send a little adventure"}
          <ArrowRight size={17} />
        </button>
      </form>
    </Modal>
  );
}
