"use client";
import { ArrowUpRight, Flag } from "lucide-react";
import { questLocationLabel } from "@/lib/map-location";
import type { Quest } from "@/lib/types";
import { QuestIcon } from "./quest-icon";

export default function QuestLog({
  quests,
  onSelect,
}: {
  quests: Quest[];
  onSelect: (quest: Quest) => void;
}) {
  return (
    <section className="log-section">
      <div className="log-header">
        <h2>
          All quests <span>{quests.length}</span>
        </h2>
        <Flag size={20} />
      </div>
      {quests.length ? (
        quests.map((q) => (
          <button key={q.id} className="log-row" onClick={() => onSelect(q)}>
            <div className={`category-icon category-${q.category}`}>
              <QuestIcon category={q.category} />
            </div>
            <div>
              <h3>{q.title}</h3>
              <p>{questLocationLabel(q)}</p>
            </div>
            <span className={`quest-state ${q.status}`}>
              {q.status === "completed"
                ? "COMPLETED"
                : q.status === "in_progress"
                  ? "IN PROGRESS"
                  : "AVAILABLE"}
            </span>
            <b>+{q.reward} XP</b>
            <ArrowUpRight size={17} />
          </button>
        ))
      ) : (
        <div className="empty-state">
          <Flag size={30} />
          <h3>No quests yet.</h3>
          <p>Your adventures will appear here as soon as you create a quest.</p>
        </div>
      )}
    </section>
  );
}
