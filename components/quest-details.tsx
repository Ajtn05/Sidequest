"use client";
import { useState } from "react";
import {
  ArrowRight,
  CheckCheck,
  Heart,
  MapPin,
  Navigation,
  Trash2,
} from "lucide-react";
import type { DateRecord, Place, Profile, Quest } from "@/lib/types";
import { formatDate, today } from "@/lib/dates";
import { placeLocationQuery } from "@/lib/google-maps";
import { questLocationLabel } from "@/lib/map-location";
import { GoogleMapsLink } from "./google-maps-link";
import { PhotoGallery, PhotoPicker } from "./photos";

export default function QuestDetails({
  quest: q,
  profiles,
  profile,
  demo,
  busy,
  memory,
  onAdvance,
  onRemove,
  onShowMap,
  onSwitch,
  onLogMemory,
}: {
  quest: Quest;
  profiles: Profile[];
  profile: Profile;
  demo: boolean;
  busy: boolean;
  memory?: Place;
  onAdvance: (
    quest: Quest,
    record?: DateRecord,
    files?: File[],
  ) => Promise<void>;
  onRemove: (quest: Quest) => Promise<void>;
  onShowMap?: () => void;
  onSwitch: () => void;
  onLogMemory: () => void;
}) {
  const [record, setRecord] = useState(false);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const creator = profiles.find((person) => person.id === q.created_by);
  const recipient = profiles.find((person) => person.id !== q.created_by);
  const sentByMe = q.created_by === profile.id;
  return (
    <div className="quest-details">
      <div className="detail-info">
        <p className="detail-description">{q.description}</p>
        <p className="detail-byline">
          From {creator?.name || "your partner"} · For{" "}
          {recipient?.name || "your partner"}
        </p>
        <div className="detail-meta">
          <span>
            <MapPin size={15} />
            {questLocationLabel(q)}
          </span>
          <span>
            <Heart size={14} /> +{q.reward} XP
          </span>
        </div>
        {memory && (
          <>
            {memory.occurred_on && (
              <time className="record-date" dateTime={memory.occurred_on}>
                {formatDate(memory.occurred_on, "medium")}
              </time>
            )}
            {memory.note && <p className="place-note">{memory.note}</p>}
            <PhotoGallery paths={memory.photos} title={memory.title} />
          </>
        )}
        {!sentByMe && q.status === "in_progress" && (
          <div className="completion-record">
            <label className="inline-check">
              <input
                type="checkbox"
                checked={record}
                disabled={busy}
                onChange={(event) => setRecord(event.target.checked)}
              />{" "}
              Log this date in Memories
            </label>
            {record && (
              <div className="stacked-form">
                <label>
                  Date
                  <input
                    type="date"
                    required
                    value={date}
                    disabled={busy}
                    onChange={(event) => setDate(event.target.value)}
                  />
                </label>
                <label>
                  Notes <span>(optional)</span>
                  <textarea
                    maxLength={500}
                    value={note}
                    disabled={busy}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <PhotoPicker
                  files={files}
                  onChange={setFiles}
                  disabled={busy}
                />
              </div>
            )}
          </div>
        )}
        {sentByMe && q.status !== "completed" && (
          <p className="waiting-note">
            {q.status === "in_progress"
              ? `${recipient?.name || "Your partner"} is on the mission.`
              : `Waiting for ${recipient?.name || "your partner"} to accept.`}
          </p>
        )}
        {q.status === "completed" && (
          <p className="completed-note">
            <CheckCheck size={17} /> Mission completed
          </p>
        )}
      </div>
      <footer className="detail-actions">
        <GoogleMapsLink url={q.maps_url} query={placeLocationQuery(q)} />
        {onShowMap && (
          <button className="button small secondary" onClick={onShowMap}>
            <Navigation size={14} /> Show on our map
          </button>
        )}
        {q.status === "completed" ? (
          !memory && (
            <button className="button small" onClick={onLogMemory}>
              Log this date
            </button>
          )
        ) : sentByMe ? (
          demo && (
            <button className="button small secondary" onClick={onSwitch}>
              Try the recipient view <ArrowRight size={14} />
            </button>
          )
        ) : (
          <button
            className="button small"
            disabled={busy || (record && !date)}
            onClick={() =>
              void onAdvance(
                q,
                record ? { occurred_on: date, note } : undefined,
                record ? files : [],
              )
            }
          >
            {busy
              ? "Saving…"
              : q.status === "available"
                ? "Accept mission"
                : "Mission complete"}
          </button>
        )}
        {sentByMe && !confirmRemove && (
          <button
            className="button small secondary"
            onClick={() => setConfirmRemove(true)}
            disabled={busy}
          >
            <Trash2 size={14} /> Delete quest
          </button>
        )}
      </footer>
      {sentByMe && confirmRemove && (
        <div className="quest-delete-confirm">
          <p>
            {q.status === "completed"
              ? "Delete this quest and remove its XP?"
              : "Delete this quest from your shared world?"}
          </p>
          <div className="detail-actions">
            <button
              className="button small secondary"
              disabled={busy}
              onClick={() => setConfirmRemove(false)}
            >
              Keep quest
            </button>
            <button
              className="button small"
              disabled={busy}
              onClick={() => void onRemove(q)}
            >
              {busy ? "Deleting…" : "Confirm deletion"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
