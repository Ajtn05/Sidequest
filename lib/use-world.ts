"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import { demoProfiles, demoQuests } from "./demo";
import { parseGoogleMapsLink } from "./google-maps";
import { uploadPhotos, removePhotos, validatePhotos } from "./photos";
import type {
  DateRecord,
  Place,
  PlaceInput,
  Profile,
  Quest,
  QuestStatus,
} from "./types";

export function useWorld() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile>(demoProfiles[0]);
  const [profiles, setProfiles] = useState<Profile[]>(demoProfiles);
  const [quests, setQuests] = useState<Quest[]>(demoQuests);
  const [places, setPlaces] = useState<Place[]>([]);
  const worldPlaces = useMemo(
    () => places.filter((place) => place.couple_id === profile.couple_id),
    [places, profile.couple_id],
  );
  const [placesError, setPlacesError] = useState("");
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const watch = useRef<number | null>(null);
  const locationGeneration = useRef(0);
  const locationErrorCount = useRef(0);
  const locationHeartbeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const locationQueue = useRef<Promise<unknown>>(Promise.resolve());
  const activeUser = useRef<string | null>(null);
  const refreshSequence = useRef(0);
  const appliedRefresh = useRef(0);
  const demo = !session;
  const userId = session?.user.id ?? null;
  const accessToken = session?.access_token ?? null;
  const coupleId = !demo && profile.id === userId ? profile.couple_id : null;
  const locationSavedOnServer =
    !demo && profile.id === session?.user.id && profile.sharing_location;
  const accessTokenRef = useRef(accessToken);
  const refresh = useCallback(async (userId: string) => {
    const db = getSupabase();
    if (!db) return;
    const sequence = ++refreshSequence.current;
    const isCurrent = () =>
      activeUser.current === userId && sequence > appliedRefresh.current;
    const { data: me, error: profileError } = await db
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();
    if (!isCurrent()) return;
    if (profileError) {
      setError(profileError.message);
      return;
    }
    if (me.couple_id) {
      const [people, missions, savedPlaces] = await Promise.all([
        db.from("profiles").select("*").eq("couple_id", me.couple_id),
        db
          .from("quests")
          .select("*")
          .eq("couple_id", me.couple_id)
          .order("created_at", { ascending: false }),
        db
          .from("places")
          .select("*")
          .eq("couple_id", me.couple_id)
          .order("created_at", { ascending: false }),
      ]);
      if (!isCurrent()) return;
      if (people.error || missions.error) {
        setError(
          people.error?.message || missions.error?.message || "Unable to sync.",
        );
        return;
      }
      setPlacesError(
        savedPlaces.error
          ? "Couldn’t load your places. Please try again later."
          : "",
      );
      if (!savedPlaces.error) setPlaces(savedPlaces.data || []);
      setProfiles(people.data || []);
      setQuests(missions.data || []);
    } else {
      setPlaces([]);
      setPlacesError("");
      setProfiles([me]);
      setQuests([]);
    }
    appliedRefresh.current = sequence;
    setProfile(me);
  }, []);

  useEffect(() => {
    const db = getSupabase();
    const restoreDemo = () => {
      try {
        const pending = localStorage.getItem("sidequest-demo-completion-v1");
        if (pending) {
          const value = JSON.parse(pending);
          localStorage.setItem(
            "sidequest-demo-v1",
            JSON.stringify(value.quests),
          );
          localStorage.setItem(
            "sidequest-demo-places-v1",
            JSON.stringify(value.places),
          );
          localStorage.removeItem("sidequest-demo-completion-v1");
        }
      } catch {
        /* Keep the pending snapshot for the next successful storage read. */
      }
      let savedQuests = demoQuests;
      try {
        const saved = localStorage.getItem("sidequest-demo-v1");
        if (saved) savedQuests = JSON.parse(saved);
      } catch {
        /* Fresh demo if storage is unavailable. */
      }
      let storedPlaces: Place[] = [];
      try {
        const saved = JSON.parse(
          localStorage.getItem("sidequest-demo-places-v1") || "[]",
        );
        if (Array.isArray(saved))
          storedPlaces = saved.filter((place) => place?.couple_id === "demo");
      } catch {
        /* Storage is optional in demo mode. */
      }
      setPlaces(storedPlaces);
      setPlacesError("");
      setProfile(demoProfiles[0]);
      setProfiles(demoProfiles);
      setQuests(savedQuests);
    };
    if (!db) {
      queueMicrotask(() => {
        restoreDemo();
        setReady(true);
      });
      return;
    }
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_event, next) => {
      activeUser.current = next?.user.id || null;
      setSession(next);
      setReady(true);
      if (!next) {
        locationGeneration.current++;
        locationErrorCount.current = 0;
        if (watch.current !== null)
          navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
        if (locationHeartbeat.current) clearInterval(locationHeartbeat.current);
        locationHeartbeat.current = null;
        setSharing(false);
        restoreDemo();
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    accessTokenRef.current = accessToken;
    if (!accessToken) return;
    const db = getSupabase();
    if (!db) return;
    let active = true;
    void db.realtime.setAuth(accessToken).catch(() => {
      if (active)
        setError(
          "Live updates are reconnecting. Your world will refresh automatically.",
        );
    });
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void refresh(userId);
    });
    return () => {
      active = false;
    };
  }, [userId, refresh]);

  useEffect(() => {
    if (!userId) return;
    const db = getSupabase();
    if (!db) return;
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const reload = () => {
      if (active) void refresh(userId);
    };
    const scheduleReload = () => {
      if (!active) return;
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        reload();
      }, 250);
    };
    const channelName = coupleId
      ? `world-${userId}-${coupleId}`
      : `world-${userId}`;
    let channel = db.channel(channelName);
    if (coupleId) {
      const filter = `couple_id=eq.${coupleId}`;
      channel = channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "places", filter },
          scheduleReload,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "quests", filter },
          scheduleReload,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "profiles", filter },
          scheduleReload,
        );
    } else {
      channel = channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${userId}`,
        },
        scheduleReload,
      );
    }
    const token = accessTokenRef.current;
    const authReady = token ? db.realtime.setAuth(token) : Promise.resolve();
    void authReady
      .then(() => {
        if (active) channel.subscribe();
      })
      .catch(() => {
        if (active)
          setError(
            "Live updates are reconnecting. Your world will refresh automatically.",
          );
      });
    const interval = setInterval(reload, 30000);
    return () => {
      active = false;
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      clearInterval(interval);
      void db.removeChannel(channel);
    };
  }, [userId, coupleId, refresh]);

  useEffect(() => {
    if (ready && demo) {
      try {
        localStorage.setItem("sidequest-demo-v1", JSON.stringify(quests));
      } catch {
        /* The demo still works without browser storage. */
      }
    }
  }, [quests, demo, ready]);
  useEffect(
    () => () => {
      locationGeneration.current++;
      if (locationHeartbeat.current) clearInterval(locationHeartbeat.current);
      if (watch.current !== null)
        navigator.geolocation.clearWatch(watch.current);
    },
    [],
  );

  useEffect(() => {
    if (ready && demo) {
      try {
        localStorage.setItem(
          "sidequest-demo-places-v1",
          JSON.stringify(places),
        );
      } catch {
        /* Storage is optional in demo mode. */
      }
    }
  }, [places, ready, demo]);

  const placesRef = useRef(places);
  useEffect(() => {
    placesRef.current = places;
  }, [places]);
  function commitPlaces(next: Place[]) {
    localStorage.setItem("sidequest-demo-places-v1", JSON.stringify(next));
    placesRef.current = next;
    setPlaces(next);
  }
  function commitDemoQuestAndPlaces(nextQuests: Quest[], nextPlaces: Place[]) {
    // A single snapshot lets both records recover together if a storage write fails.
    localStorage.setItem(
      "sidequest-demo-completion-v1",
      JSON.stringify({ quests: nextQuests, places: nextPlaces }),
    );
    placesRef.current = nextPlaces;
    setPlaces(nextPlaces);
    setQuests(nextQuests);
    try {
      localStorage.setItem(
        "sidequest-demo-places-v1",
        JSON.stringify(nextPlaces),
      );
      localStorage.setItem("sidequest-demo-v1", JSON.stringify(nextQuests));
      localStorage.removeItem("sidequest-demo-completion-v1");
    } catch {
      /* The saved snapshot can restore both records on the next visit. */
    }
  }
  async function savePlace(input: PlaceInput, id?: string, files: File[] = []) {
    const couple_id = profile.couple_id;
    if (!couple_id) throw new Error("Create or join a world to save a place.");
    input = { ...input, title: input.title.trim(), note: input.note.trim() };
    if (!input.title || input.title.length > 80)
      throw new Error("Enter a name of up to 80 characters.");
    if (input.note.length > 500)
      throw new Error("Notes can have up to 500 characters.");
    if (input.maps_url && !parseGoogleMapsLink(input.maps_url))
      throw new Error("Paste a valid Google Maps link.");
    if (input.kind === "favorite" && input.latitude == null && !input.maps_url)
      throw new Error("Choose a location or attach a Google Maps link.");
    if ((input.latitude == null) !== (input.longitude == null))
      throw new Error("Choose a valid location.");
    validatePhotos(files, input.photos?.length || 0);
    const uploaded = await uploadPhotos(files, demo, couple_id, profile.id);
    const previous = placesRef.current.find((place) => place.id === id);
    const data = {
      ...input,
      occurred_on: input.occurred_on || null,
      photos: [...(input.photos || []), ...uploaded],
    };
    try {
      if (demo) {
        const place = { ...data, couple_id, id: id || crypto.randomUUID() };
        commitPlaces(
          id
            ? placesRef.current.map((p) => (p.id === id ? place : p))
            : [place, ...placesRef.current],
        );
      } else {
        const table = getSupabase()!.from("places");
        const updates = { ...data };
        delete updates.quest_id;
        const query = id
          ? table.update(updates).eq("id", id)
          : table.insert({ ...data, couple_id });
        const { error } = await query.select("id").single();
        if (error)
          throw new Error(
            "Couldn’t save this place. Check your connection and try again.",
          );
      }
    } catch (error) {
      await removePhotos(uploaded, demo).catch(() => {});
      throw error;
    }
    const removed = (previous?.photos || []).filter(
      (path) => !data.photos.includes(path),
    );
    // Storage policies also protect files that are still linked to another record.
    const unused = demo
      ? removed.filter(
          (path) =>
            !placesRef.current.some((place) => place.photos?.includes(path)),
        )
      : removed;
    await removePhotos(unused, demo).catch(() => {});
    if (!demo) await refresh(session!.user.id);
  }

  async function removePlace(id: string) {
    const previous = placesRef.current.find((place) => place.id === id);
    if (demo) commitPlaces(placesRef.current.filter((p) => p.id !== id));
    else {
      const { error } = await getSupabase()!
        .from("places")
        .delete()
        .eq("id", id)
        .select("id")
        .single();
      if (error)
        throw new Error("Couldn’t remove this place. Please try again.");
      await refresh(session!.user.id);
    }
    const unused = (previous?.photos || []).filter(
      (path) =>
        !demo ||
        !placesRef.current.some((place) => place.photos?.includes(path)),
    );
    await removePhotos(unused, demo).catch(() => {});
  }

  async function completeQuest(
    q: Quest,
    record?: DateRecord,
    files: File[] = [],
  ) {
    if (!record) return changeStatus(q.id, "completed");
    if (q.created_by === profile.id || q.status !== "in_progress")
      throw new Error("Only the recipient can complete an accepted quest.");
    validatePhotos(files);
    const memoryId = crypto.randomUUID();
    const uploaded = await uploadPhotos(
      files,
      demo,
      profile.couple_id!,
      profile.id,
    );
    try {
      if (demo) {
        const memory: Place = {
          id: memoryId,
          couple_id: "demo",
          kind: "memory",
          title: q.title,
          note: record.note,
          occurred_on: record.occurred_on,
          photos: uploaded,
          latitude: q.latitude,
          longitude: q.longitude,
          location_name: q.location_name,
          maps_url: q.maps_url,
          quest_id: q.id,
        };
        const nextPlaces = [
          memory,
          ...placesRef.current.filter((place) => place.quest_id !== q.id),
        ];
        const nextQuests = quests.map((quest) =>
          quest.id === q.id
            ? {
                ...quest,
                status: "completed" as const,
                completed_at: new Date().toISOString(),
              }
            : quest,
        );
        commitDemoQuestAndPlaces(nextQuests, nextPlaces);
      } else {
        const { data: savedId, error } = await getSupabase()!.rpc(
          "complete_quest_with_memory",
          {
            quest_id: q.id,
            memory_id: memoryId,
            record_date: record.occurred_on,
            record_note: record.note,
            record_photos: uploaded,
          },
        );
        if (error) throw new Error(error.message);
        if (savedId !== memoryId)
          await removePhotos(uploaded, demo).catch(() => {});
      }
    } catch (error) {
      await removePhotos(uploaded, demo).catch(() => {});
      throw error;
    }
    if (!demo) await refresh(session!.user.id);
  }

  async function addQuest(
    input: Omit<
      Quest,
      | "id"
      | "couple_id"
      | "created_at"
      | "completed_at"
      | "created_by"
      | "status"
    >,
  ) {
    if (
      !profiles.some(
        (person) =>
          person.id !== profile.id && person.couple_id === profile.couple_id,
      )
    )
      throw new Error("Pair with your partner before creating a quest.");
    const title = input.title.trim();
    const description = input.description.trim();
    const location_name = input.location_name.trim();
    const maps_url = input.maps_url?.trim() || null;
    if (!title || title.length > 80)
      throw new Error("Enter a mission title of up to 80 characters.");
    if (!description || description.length > 500)
      throw new Error("Enter mission details of up to 500 characters.");
    if (maps_url && !parseGoogleMapsLink(maps_url))
      throw new Error("Paste a valid Google Maps link.");
    const data = {
      ...input,
      title,
      description,
      location_name,
      maps_url,
    };
    if (demo) {
      setQuests((prev) => [
        {
          ...data,
          id: crypto.randomUUID(),
          couple_id: "demo",
          created_by: profile.id,
          status: "available",
          created_at: new Date().toISOString(),
          completed_at: null,
        },
        ...prev,
      ]);
      return;
    }
    const { error } = await getSupabase()!
      .from("quests")
      .insert({
        ...data,
        couple_id: profile.couple_id,
        created_by: session!.user.id,
      });
    if (error) throw error;
    await refresh(session!.user.id);
  }
  async function changeStatus(id: string, status: QuestStatus) {
    const quest = quests.find((q) => q.id === id);
    if (!quest || quest.created_by === profile.id)
      throw new Error("Only the recipient can accept or complete this quest.");
    if (!(
      (quest.status === "available" && status === "in_progress") ||
      (quest.status === "in_progress" && status === "completed")
    ))
      throw new Error("That mission transition is not available.");
    if (demo) {
      setQuests((prev) =>
        prev.map((q) =>
          q.id === id
            ? {
                ...q,
                status,
                completed_at:
                  status === "completed" ? new Date().toISOString() : null,
              }
            : q,
        ),
      );
      return;
    }
    const { error } = await getSupabase()!.rpc("set_quest_status", {
      quest_id: id,
      new_status: status,
    });
    if (error) throw error;
    await refresh(session!.user.id);
  }
  async function removeQuest(id: string) {
    const quest = quests.find((item) => item.id === id);
    if (!quest || quest.created_by !== profile.id)
      throw new Error("Only the requester can delete this quest.");
    if (demo) {
      const nextQuests = quests.filter((item) => item.id !== id);
      if (placesRef.current.some((place) => place.quest_id === id)) {
        commitDemoQuestAndPlaces(
          nextQuests,
          placesRef.current.map((place) =>
            place.quest_id === id ? { ...place, quest_id: null } : place,
          ),
        );
      } else {
        setQuests(nextQuests);
      }
      return;
    }
    const { error } = await getSupabase()!.from("quests").delete().eq("id", id);
    if (error) throw error;
    await refresh(session!.user.id);
  }
  function switchDemo() {
    if (demo) setProfile((p) => demoProfiles.find((d) => d.id !== p.id)!);
  }
  async function pauseSharing() {
    locationGeneration.current++;
    locationErrorCount.current = 0;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    if (locationHeartbeat.current) clearInterval(locationHeartbeat.current);
    locationHeartbeat.current = null;
    setSharing(false);
    if (!demo && profile.id === session?.user.id && profile.couple_id) {
      await locationQueue.current.catch(() => {});
      const { error } = await getSupabase()!.rpc("share_location", {
        lat: null,
        lng: null,
      });
      if (error) throw error;
      await refresh(session!.user.id);
    }
  }
  async function startSharing() {
    if (demo)
      throw new Error(
        "Sign in and pair with your partner to share your real location.",
      );
    if (!profile.couple_id)
      throw new Error("Pair with your partner before sharing your location.");
    if (!navigator.geolocation)
      throw new Error("Your browser does not support location sharing.");
    if (watch.current !== null) return;
    locationErrorCount.current = 0;
    const generation = ++locationGeneration.current;
    const receivePosition = async (position: GeolocationPosition) => {
      if (locationGeneration.current !== generation) return;
      locationErrorCount.current = 0;
      const update = locationQueue.current
        .catch(() => {})
        .then(async () => {
          if (locationGeneration.current !== generation) return { error: null };
          return await getSupabase()!.rpc("share_location", {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        });
      locationQueue.current = update;
      const { error } = await update;
      if (locationGeneration.current !== generation) return;
      if (error) {
        setError(error.message);
        void pauseSharing().catch(() => {});
      } else {
        setSharing(true);
        void refresh(session!.user.id);
      }
    };
    const receiveError = (e: GeolocationPositionError) => {
      if (locationGeneration.current !== generation) return;
      if (e.code === 1) {
        setError(
          "Location permission was declined. You can enable it in your browser settings.",
        );
        void pauseSharing().catch(() => {});
        return;
      }
      locationErrorCount.current += 1;
      if (locationErrorCount.current >= 3) {
        setError("We couldn’t find your location. Please try again.");
        void pauseSharing().catch(() => {});
      }
    };
    const options = {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 20000,
    };
    watch.current = navigator.geolocation.watchPosition(
      receivePosition,
      receiveError,
      options,
    );
    locationHeartbeat.current = setInterval(() => {
      if (document.visibilityState === "visible")
        navigator.geolocation.getCurrentPosition(
          receivePosition,
          receiveError,
          options,
        );
    }, 30000);
  }
  async function signOut() {
    if (!demo) await pauseSharing();
    const { error } = await getSupabase()!.auth.signOut();
    if (error) throw error;
    setError("");
  }
  return {
    ready,
    demo,
    session,
    profile,
    profiles,
    quests,
    error,
    setError,
    sharing,
    locationSavedOnServer,
    places: worldPlaces,
    placesError,
    savePlace,
    removePlace,
    addQuest,
    removeQuest,
    changeStatus,
    completeQuest,
    switchDemo,
    startSharing,
    pauseSharing,
    signOut,
    refresh,
  };
}
