"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, useCallback, useEffect } from "react";
import {
  Heart,
  Map,
  Flag,
  BarChart3,
  Settings,
  ArrowUpRight,
  ArrowRight,
  Plus,
  ChevronDown,
  Check,
  MapPin,
  X,
  Camera,
  CalendarDays,
} from "lucide-react";
import { useWorld } from "@/lib/use-world";
import { useMapFilters } from "@/lib/use-map-filters";
import { questLocationLabel } from "@/lib/map-location";
import { sortedPlans } from "@/lib/dates";
import type { DateRecord, Quest } from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import { QuestIcon } from "./quest-icon";
import Modal from "./modal";
import Account from "./account";
import QuestDetails from "./quest-details";
import PlannedDates, { MapPlannedDates } from "./planned-dates";
import MemoryBook, { MemoryEditor, type MemoryDraft } from "./memory-book";
import CreateQuestModal, {
  emptyQuestForm,
  type QuestForm,
} from "./create-quest-modal";
import QuestLog from "./quest-log";
import StatsView from "./stats-view";
import SettingsModal from "./settings-modal";

const WorldMap = dynamic(() => import("./world-map"), {
  ssr: false,
  loading: () => <div className="world-map skeleton-map" />,
});

type PageId = "map" | "log" | "plans" | "memories" | "stats";

const navItems: { id: PageId; label: string; icon: typeof Map }[] = [
  { id: "map", label: "Map & quests", icon: Map },
  { id: "log", label: "Quest Log", icon: Flag },
  { id: "plans", label: "Planned dates", icon: CalendarDays },
  { id: "memories", label: "Memories", icon: Camera },
  { id: "stats", label: "Our stats", icon: BarChart3 },
];

const validPages = new Set<PageId>([
  "map",
  "log",
  "plans",
  "memories",
  "stats",
]);

function pageFromLocation(): PageId {
  if (typeof window === "undefined") return "map";
  const param = new URLSearchParams(window.location.search).get("tab");
  return param && validPages.has(param as PageId) ? (param as PageId) : "map";
}

export default function Dashboard() {
  const world = useWorld();
  const mapFilters = useMapFilters();
  const { profile, profiles, quests, demo, sharing } = world;
  const [desktopPanelTarget, setDesktopPanelTarget] =
    useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState<PageId>("map");
  const [tab, setTab] = useState("active");
  const [questScope, setQuestScope] = useState("all");
  const [account, setAccount] = useState(false);
  const [settings, setSettings] = useState(false);
  const [create, setCreate] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState<MemoryDraft>(null);
  const [mapQuestId, setMapQuestId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>("coffee-run");
  const [form, setForm] = useState<QuestForm>(emptyQuestForm);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState("");
  const [picking, setPicking] = useState(false);
  const [mapFocus, setMapFocus] = useState<[number, number] | null>(null);
  const [muted, setMuted] = useState(true);

  const navigateTo = useCallback((next: PageId) => {
    setPage(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "map") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      const target = `${url.pathname}${url.search}${url.hash}`;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (target !== current) {
        window.history.pushState(null, "", target);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncPage = () => {
      if (active) setPage(pageFromLocation());
    };
    queueMicrotask(syncPage);
    window.addEventListener("popstate", syncPage);
    return () => {
      active = false;
      window.removeEventListener("popstate", syncPage);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(id);
  }, [toast]);

  const closeAccount = useCallback(() => setAccount(false), []);
  const closeSettings = useCallback(() => setSettings(false), []);
  const closeCreate = useCallback(() => setCreate(false), []);
  const closeDetail = useCallback(() => setDetailId(null), []);
  const selectQuest = useCallback((q: Quest) => {
    setSelected(q.id);
    setDetailId(q.id);
  }, []);

  const detail = quests.find((q) => q.id === detailId);
  const active = quests.filter((q) => q.status !== "completed");
  const plannedDates = sortedPlans(world.places);
  const completed = quests.filter((q) => q.status === "completed");
  const currentMission =
    active.find((q) => q.id === selected) ||
    active.find(
      (q) => q.created_by !== profile.id && q.status === "in_progress",
    ) ||
    active.find((q) => q.created_by !== profile.id) ||
    active[0];
  const missionRecipient = profiles.find(
    (person) => person.id !== currentMission?.created_by,
  );
  const visibleQuests = (tab === "active" ? active : completed).filter(
    (q) =>
      questScope === "all" ||
      (questScope === "sent"
        ? q.created_by === profile.id
        : q.created_by !== profile.id),
  );
  const partner = profiles.find((p) => p.id !== profile.id);
  const searchCenter =
    profile.latitude != null && profile.longitude != null
      ? { latitude: profile.latitude, longitude: profile.longitude }
      : partner?.latitude != null && partner?.longitude != null
        ? { latitude: partner.latitude, longitude: partner.longitude }
        : undefined;

  const fail = (e: unknown) =>
    world.setError(
      e instanceof Error
        ? e.message
        : "Something went wrong. Please try again.",
    );

  async function refreshAccount() {
    const db = getSupabase();
    const { data } = await db!.auth.getSession();
    if (data.session) await world.refresh(data.session.user.id);
  }

  async function saveQuest() {
    setBusy(true);
    setFormError("");
    try {
      await world.addQuest({
        ...form,
        title: form.title.trim(),
        description: form.description.trim(),
        location_name: form.location_name.trim(),
      });
      setCreate(false);
      setForm(emptyQuestForm);
      setToast("Quest created.");
      setTab("active");
    } catch (e) {
      setFormError(
        e instanceof Error ? e.message : "Could not dispatch quest.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function advanceQuest(
    q: Quest,
    record?: DateRecord,
    files: File[] = [],
  ) {
    setBusy(true);
    try {
      const next = q.status === "available" ? "in_progress" : "completed";
      if (next === "completed") await world.completeQuest(q, record, files);
      else await world.changeStatus(q.id, next);
      closeDetail();
      setMapQuestId(null);
      setToast(
        next === "completed"
          ? `Mission complete. +${q.reward} XP.`
          : "Mission accepted.",
      );
      if (!muted && next === "completed") playSuccess();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const closeMapQuest = useCallback(() => setMapQuestId(null), []);
  const selectMapQuest = useCallback((q: Quest) => {
    setSelected(q.id);
    setMapQuestId(q.id);
    setDetailId(null);
  }, []);

  async function removeQuest(q: Quest) {
    setBusy(true);
    try {
      await world.removeQuest(q.id);
      setDetailId((id) => (id === q.id ? null : id));
      setMapQuestId((id) => (id === q.id ? null : id));
      setSelected((id) => (id === q.id ? null : id));
      setToast("Quest deleted.");
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  function openCreate() {
    if (!demo && !partner) {
      setAccount(true);
      return;
    }
    setFormError("");
    setCreate(true);
  }

  function openPlan() {
    setMemoryDraft({ kind: "plan" });
  }

  function openMemoryDraft(draft: Exclude<MemoryDraft, null>) {
    if (profile.couple_id) setMemoryDraft(draft);
    else setAccount(true);
  }

  function questContent(q: Quest, showMap = false) {
    return (
      <QuestDetails
        key={q.id}
        quest={q}
        profiles={profiles}
        profile={profile}
        demo={demo}
        busy={busy}
        memory={world.places.find((place) => place.quest_id === q.id)}
        onAdvance={advanceQuest}
        onRemove={removeQuest}
        onSwitch={() => world.switchDemo()}
        onLogMemory={() => {
          closeDetail();
          setMapQuestId(null);
          setMemoryDraft({ quest: q });
        }}
        onShowMap={
          showMap && q.latitude != null && q.longitude != null
            ? () => {
                closeDetail();
                navigateTo("map");
                setSelected(q.id);
                setMapQuestId(q.id);
                mapFilters.revealOnMap("quests");
                setMapFocus([q.longitude!, q.latitude!]);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            : undefined
        }
      />
    );
  }

  const mapQuest = quests.find((q) => q.id === mapQuestId);

  async function toggleLocation() {
    try {
      if (sharing) await world.pauseSharing();
      else await world.startSharing();
    } catch (e) {
      fail(e);
    }
  }

  function handlePick(lat: number, lng: number, name?: string) {
    setForm((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      location_name: name?.slice(0, 100) || prev.location_name,
    }));
    setPicking(false);
    setCreate(true);
  }

  if (!world.ready || (world.session && profile.id !== world.session.user.id))
    return (
      <div className="app-loading">
        <Heart size={30} fill="currentColor" />
        <h1>Loading your little world…</h1>
        {world.error && (
          <>
            <p role="alert">{world.error}</p>
            <button
              className="button"
              onClick={() => void world.signOut().catch(fail)}
            >
              Return to demo
            </button>
          </>
        )}
      </div>
    );

  return (
    <div className="app-shell">
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-inner">
            <Link
              className="wordmark"
              href="/"
              aria-label="Sidequest home"
              onClick={(e) => {
                if (
                  e.button === 0 &&
                  !e.metaKey &&
                  !e.ctrlKey &&
                  !e.shiftKey &&
                  !e.altKey
                ) {
                  e.preventDefault();
                  navigateTo("map");
                }
              }}
            >
              SIDEQUEST
              <span>
                <Heart
                  size={16}
                  fill="currentColor"
                  strokeWidth={0}
                  aria-hidden="true"
                />
              </span>
            </Link>
            <nav className="topnav" aria-label="Main navigation">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  className={`topnav-link ${page === item.id ? "active" : ""}`}
                  aria-current={page === item.id ? "page" : undefined}
                  onClick={() => navigateTo(item.id)}
                >
                  <item.icon size={17} />
                  <span>{item.label}</span>
                  {item.id === "map" && active.length > 0 && (
                    <span className="topnav-count">{active.length}</span>
                  )}
                </button>
              ))}
            </nav>
            <div className="topbar-actions">
              <button
                className="icon-button settings-button"
                aria-label="World settings"
                onClick={() => setSettings(true)}
              >
                <Settings size={19} />
              </button>
              <button
                className="account-button"
                onClick={() =>
                  world.session && profile.couple_id
                    ? setSettings(true)
                    : setAccount(true)
                }
              >
                {demo ? (
                  <>
                    <span>Sign in</span>
                    <ArrowUpRight size={14} />
                  </>
                ) : (
                  <>
                    <span className="avatar pink-avatar">
                      {profile.name.slice(0, 1)}
                    </span>
                    <span className="account-name">{profile.name}</span>
                    <ChevronDown size={13} />
                  </>
                )}
              </button>
            </div>
          </div>
        </header>
        <main className="workspace-main">
          <div className="workspace-toolbar">
            <div className="workspace-heading">
              <h1 className={page === "map" ? "sr-only" : undefined}>
                {page === "map"
                  ? "Map & quests"
                  : page === "log"
                    ? "Quest Log"
                    : page === "plans"
                      ? "Planned dates"
                      : page === "memories"
                        ? "Memories"
                        : "Our stats"}
              </h1>
            </div>
          </div>
          {!demo && !profile.couple_id && (
            <div className="pairing-banner">
              <span>Invite your partner to share quests and locations.</span>
              <button onClick={() => setAccount(true)}>
                Pair with your partner <ArrowRight size={14} />
              </button>
            </div>
          )}
          {page === "map" ? (
            <>
              <div className="world-stage">
                <section className="map-section" aria-label="Our world map">
                  <WorldMap
                    key={demo ? "demo" : profile.couple_id || profile.id}
                    desktopPanelTarget={desktopPanelTarget}
                    mapCard={
                      mapQuest
                        ? {
                            quest: mapQuest,
                            initial:
                              profiles
                                .find(
                                  (person) => person.id === mapQuest.created_by,
                                )
                                ?.name.slice(0, 1) || "♡",
                            content: questContent(mapQuest),
                            onClose: closeMapQuest,
                          }
                        : null
                    }
                    savedPlaces={
                      profile.couple_id
                        ? {
                            places: world.places,
                            loadError: world.placesError,
                            save: world.savePlace,
                            remove: world.removePlace,
                          }
                        : undefined
                    }
                    missionPanel={
                      currentMission ? (
                        <aside
                          className="mission-note"
                          aria-label="Featured mission"
                        >
                          <div className="mission-note-header">
                            <span className="mission-note-label">
                              Current mission
                            </span>
                          </div>
                          <div
                            id="map-mission-details"
                            className="mission-note-details"
                          >
                            <div className="mission-note-address">
                              <span>
                                For {missionRecipient?.name || "your partner"}
                              </span>
                              <div
                                className={`category-icon category-${currentMission.category}`}
                                aria-hidden="true"
                              >
                                <QuestIcon
                                  category={currentMission.category}
                                  size={26}
                                />
                              </div>
                            </div>
                            <h2>
                              <button
                                className="mission-note-action"
                                onClick={() => selectQuest(currentMission)}
                              >
                                <span>{currentMission.title}</span>
                                <ArrowUpRight size={19} aria-hidden="true" />
                              </button>
                            </h2>
                            <p className="mission-note-message">
                              {currentMission.description}
                            </p>
                            <div className="mission-note-meta">
                              <span>
                                <MapPin size={15} />
                                {questLocationLabel(currentMission)}
                              </span>
                              <b>
                                <Heart size={13} fill="currentColor" /> +
                                {currentMission.reward} XP
                              </b>
                            </div>
                          </div>
                        </aside>
                      ) : null
                    }
                    questPanel={
                      <section className="quests-section">
                        <div className="section-toolbar">
                          <div
                            className="quest-tabs"
                            role="tablist"
                            aria-label="Quest status"
                          >
                            <button
                              role="tab"
                              aria-selected={tab === "active"}
                              className={tab === "active" ? "selected" : ""}
                              onClick={() => setTab("active")}
                            >
                              Active quests <span>{active.length}</span>
                            </button>
                            <button
                              role="tab"
                              aria-selected={tab === "completed"}
                              className={tab === "completed" ? "selected" : ""}
                              onClick={() => setTab("completed")}
                            >
                              Completed <span>{completed.length}</span>
                            </button>
                          </div>
                          <label className="quest-scope">
                            <span className="sr-only">Quest recipient</span>
                            <select
                              aria-label="Quest recipient"
                              value={questScope}
                              onChange={(e) => setQuestScope(e.target.value)}
                            >
                              <option value="all">All quests</option>
                              <option value="received">For me</option>
                              <option value="sent">Sent</option>
                            </select>
                          </label>
                        </div>
                        <div className="quest-panel-actions">
                          <button className="button small" onClick={openCreate}>
                            <Plus size={15} /> Create a quest
                          </button>
                          {demo && (
                            <button
                              className="text-button"
                              onClick={() => world.switchDemo()}
                            >
                              Demo · Playing as {profile.name} · Switch
                            </button>
                          )}
                        </div>
                        <div className="quest-grid">
                          {visibleQuests.map((quest) => (
                            <button
                              className={`quest-card ${quest.status === "in_progress" ? "in-progress" : ""}`}
                              key={quest.id}
                              onClick={() => selectQuest(quest)}
                            >
                              <div className="quest-card-top">
                                <div
                                  className={`category-icon category-${quest.category}`}
                                >
                                  <QuestIcon category={quest.category} />
                                </div>
                                {quest.status !== "available" && (
                                  <span
                                    className={`quest-state ${quest.status}`}
                                  >
                                    {quest.status === "in_progress" ? (
                                      "In progress"
                                    ) : (
                                      <>
                                        <Check size={12} /> Completed
                                      </>
                                    )}
                                  </span>
                                )}
                                <ArrowUpRight size={17} />
                              </div>
                              <span className="quest-assignment">
                                {quest.created_by === profile.id
                                  ? `For ${profiles.find((p) => p.id !== quest.created_by)?.name || "your partner"}`
                                  : `From ${profiles.find((p) => p.id === quest.created_by)?.name || "your partner"}`}
                              </span>
                              <h3>{quest.title}</h3>
                              <p>{quest.description}</p>
                              <div className="quest-card-bottom">
                                <span>
                                  <MapPin size={14} />
                                  <span>{questLocationLabel(quest)}</span>
                                </span>
                                <b>
                                  <Heart size={11} fill="currentColor" /> +
                                  {quest.reward} XP
                                </b>
                              </div>
                            </button>
                          ))}
                          {visibleQuests.length === 0 && (
                            <div className="empty-state">
                              <Flag size={28} />
                              <h3>
                                {tab === "completed"
                                  ? "No completed quests yet."
                                  : "No active quests."}
                              </h3>
                              <p>
                                {tab === "completed"
                                  ? "Completed quests will appear here."
                                  : questScope === "received"
                                    ? "Quests from your partner will appear here."
                                    : "Create a quest for your partner."}
                              </p>
                              {tab === "active" &&
                                questScope !== "received" && (
                                  <button
                                    className="button small"
                                    onClick={openCreate}
                                  >
                                    Create your first quest <Plus size={14} />
                                  </button>
                                )}
                            </div>
                          )}
                        </div>
                      </section>
                    }
                    plansPanel={
                      profile.couple_id && (
                        <MapPlannedDates
                          plans={plannedDates}
                          loadError={world.placesError}
                          onEdit={setMemoryDraft}
                          onCreate={openPlan}
                        />
                      )
                    }
                    profiles={profiles}
                    quests={quests}
                    demo={demo}
                    selected={currentMission?.id || null}
                    onSelect={selectMapQuest}
                    picking={picking}
                    onPick={handlePick}
                    mapFocus={mapFocus}
                    mapFilters={mapFilters}
                  />
                  {picking && (
                    <button
                      className="button cancel-pick small"
                      onClick={() => {
                        setPicking(false);
                        setCreate(true);
                      }}
                    >
                      Cancel pin placement <X size={14} />
                    </button>
                  )}
                </section>
                <div
                  className="desktop-map-panels"
                  ref={setDesktopPanelTarget}
                />
              </div>
            </>
          ) : page === "plans" ? (
            <PlannedDates
              places={world.places}
              loadError={world.placesError}
              onEdit={openMemoryDraft}
              onShowMap={(place) => {
                if (place.longitude == null || place.latitude == null) return;
                navigateTo("map");
                setMapQuestId(null);
                mapFilters.revealOnMap(place.kind);
                setMapFocus([place.longitude, place.latitude]);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onLog={(place) => setMemoryDraft({ place, kind: "memory" })}
            />
          ) : page === "memories" ? (
            <MemoryBook
              places={world.places}
              quests={quests}
              loadError={world.placesError}
              onEdit={openMemoryDraft}
            />
          ) : page === "log" ? (
            <QuestLog quests={quests} onSelect={selectQuest} />
          ) : (
            <StatsView
              quests={quests}
              places={world.places}
              plannedDatesCount={plannedDates.length}
            />
          )}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          <span>{toast}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {world.error && (
        <div className="error-toast" role="alert">
          <span>{world.error}</span>
          <button aria-label="Dismiss error" onClick={() => world.setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {account && (
        <Account
          onClose={closeAccount}
          paired={!!world.session}
          partnerName={!demo ? partner?.name : undefined}
          onRefresh={refreshAccount}
        />
      )}
      {create && (
        <CreateQuestModal
          form={form}
          setForm={setForm}
          partnerName={partner?.name}
          searchCenter={searchCenter}
          busy={busy}
          formError={formError}
          setFormError={setFormError}
          onSubmit={saveQuest}
          onPickOnMap={() => {
            setCreate(false);
            navigateTo("map");
            setPicking(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onClose={closeCreate}
        />
      )}
      {detail && (
        <Modal
          title={detail.title}
          eyebrow={
            detail.status === "completed"
              ? "MISSION PASSED"
              : detail.status === "in_progress"
                ? "MISSION IN PROGRESS"
                : "AVAILABLE"
          }
          onClose={closeDetail}
        >
          {questContent(detail, true)}
        </Modal>
      )}
      {memoryDraft && (
        <MemoryEditor
          draft={memoryDraft}
          save={world.savePlace}
          onRemove={world.removePlace}
          searchCenter={searchCenter}
          onClose={() => setMemoryDraft(null)}
        />
      )}
      {settings && (
        <SettingsModal
          profile={profile}
          partner={partner}
          demo={demo}
          sharing={sharing}
          locationSavedOnServer={world.locationSavedOnServer}
          muted={muted}
          onClose={closeSettings}
          onSwitchDemo={() => world.switchDemo()}
          onToggleLocation={toggleLocation}
          onPauseSharing={world.pauseSharing}
          onToggleMuted={() => setMuted(!muted)}
          onOpenAccount={() => {
            setSettings(false);
            setAccount(true);
          }}
          onRefresh={refreshAccount}
          onSignOut={world.signOut}
          onToast={setToast}
          onError={fail}
        />
      )}
    </div>
  );
}

function playSuccess() {
  try {
    const ctx = new AudioContext();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.frequency.value = freq;
      gain.gain.setValueAtTime(0.07, ctx.currentTime + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + i * 0.11 + 0.3,
      );
      oscillator.start(ctx.currentTime + i * 0.11);
      oscillator.stop(ctx.currentTime + i * 0.11 + 0.3);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    /* Sound is optional. */
  }
}
