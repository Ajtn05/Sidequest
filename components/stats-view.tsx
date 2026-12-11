"use client";
import {
  CalendarDays,
  Camera,
  CheckCheck,
  Flag,
  Lightbulb,
  MapPin,
  Trophy,
} from "lucide-react";
import type { Place, Quest } from "@/lib/types";

export default function StatsView({
  quests,
  places,
  plannedDatesCount,
}: {
  quests: Quest[];
  places: Place[];
  plannedDatesCount: number;
}) {
  const active = quests.filter((q) => q.status !== "completed");
  const completed = quests.filter((q) => q.status === "completed");
  const xp = completed.reduce((sum, q) => sum + q.reward, 0);
  const level = Math.floor(xp / 250) + 1;

  return (
    <section className="stats-section">
      <div className="stats-hero">
        <div className="stats-level">
          <div className="level-stamp" aria-hidden="true">
            <Trophy size={32} />
          </div>
          <div>
            <h2>Level {level}</h2>
            <p>{xp} love XP earned</p>
          </div>
        </div>
        <div className="stats-progress">
          <progress
            aria-label={`Progress to level ${level + 1}`}
            value={xp % 250}
            max={250}
          />
          <span>
            {250 - (xp % 250)} XP to level {level + 1}
          </span>
        </div>
      </div>
      <div className="stats-grid">
        {[
          {
            icon: CheckCheck,
            label: "Completed quests",
            count: completed.length,
          },
          { icon: Flag, label: "Active quests", count: active.length },
          {
            icon: CalendarDays,
            label: "Planned dates",
            count: plannedDatesCount,
          },
          {
            icon: Lightbulb,
            label: "Date ideas",
            count: places.filter((place) => place.kind === "date").length,
          },
          {
            icon: Camera,
            label: "Saved memories",
            count: places.filter((place) => place.kind === "memory").length,
          },
          {
            icon: MapPin,
            label: "Favorite spots",
            count: places.filter((place) => place.kind === "favorite").length,
          },
        ].map(({ icon: Icon, label, count }) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <strong>{count}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
