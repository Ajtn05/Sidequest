// Run deliberately against the configured project. Uses disposable QA accounts only.
// Supply SUPABASE_ACCESS_TOKEN and NEXT_PUBLIC_SUPABASE_URL in the process environment.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!url || !token)
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_ACCESS_TOKEN.");
const ref = new URL(url).hostname.split(".")[0];
const headers = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};
const keyResponse = await fetch(
  `https://api.supabase.com/v1/projects/${ref}/api-keys`,
  { headers },
);
if (!keyResponse.ok) throw new Error(`API key access: ${keyResponse.status}`);
const keys = await keyResponse.json();
const publicKey = keys.find((k) => k.name === "anon")?.api_key;
const adminKey = keys.find((k) => k.name === "service_role")?.api_key;
if (!publicKey || !adminKey)
  throw new Error("Live check requires public and admin key access.");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, adminKey, options);
const maker = createClient(url, publicKey, options),
  player = createClient(url, publicKey, options);
const userIds = [];
let worldId;
let channel;
function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}
try {
  const suffix = randomBytes(7).toString("hex");
  for (const [index, client] of [maker, player].entries()) {
    const data = checked(
      await client.auth.signUp({
        email: `sidequest-qa-${index}-${suffix}@example.com`,
        password: randomBytes(24).toString("base64url"),
        options: { data: { name: index ? "QA Player" : "QA Maker" } },
      }),
    );
    if (data.user) userIds.push(data.user.id);
    assert.ok(
      data.session,
      "Signup must return a usable session without SMTP.",
    );
  }
  const invite = checked(await maker.rpc("create_world"));
  checked(await player.rpc("join_world", { invite_code: invite }));
  const people = checked(await maker.from("profiles").select("*"));
  assert.equal(people.length, 2);
  worldId = people[0].couple_id;
  let receive;
  const event = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Realtime event was not delivered.")),
      20000,
    );
    receive = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
  });
  await player.realtime.setAuth(
    (await player.auth.getSession()).data.session.access_token,
  );
  channel = player.channel(`qa-${suffix}`).on(
    "postgres_changes",
    {
      event: "INSERT",
      schema: "public",
      table: "quests",
      filter: `couple_id=eq.${worldId}`,
    },
    receive,
  );
  channel.on("system", {}, (payload) =>
    console.log(
      JSON.stringify({
        realtimeSystem: payload.status,
        message: payload.message,
      }),
    ),
  );
  await new Promise((resolve, reject) => {
    channel.subscribe((status) => {
      console.log(JSON.stringify({ subscription: status }));
      if (status === "SUBSCRIBED") resolve();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
        reject(new Error("Realtime subscription failed."));
    });
  });
  const quest = checked(
    await maker
      .from("quests")
      .insert({
        couple_id: worldId,
        created_by: userIds[0],
        title: "QA live quest",
        description: "Disposable launch verification",
        category: "coffee",
        reward: 50,
        location_name: "QA test place",
      })
      .select()
      .single(),
  );
  const realtime = await event;
  assert.equal(realtime.new.id, quest.id);
  const badMaker = await maker.rpc("set_quest_status", {
    quest_id: quest.id,
    new_status: "in_progress",
  });
  assert.ok(badMaker.error);
  checked(
    await player.rpc("set_quest_status", {
      quest_id: quest.id,
      new_status: "in_progress",
    }),
  );
  checked(
    await player.rpc("set_quest_status", {
      quest_id: quest.id,
      new_status: "completed",
    }),
  );
  const done = checked(
    await maker.from("quests").select("*").eq("id", quest.id).single(),
  );
  assert.equal(done.status, "completed");
  assert.ok(done.completed_at);
  const reverse = checked(
    await player
      .from("quests")
      .insert({
        couple_id: worldId,
        created_by: userIds[1],
        title: "QA reverse quest",
        description: "Disposable reverse-direction check",
        category: "date",
        reward: 75,
      })
      .select()
      .single(),
  );
  assert.ok(
    (
      await player.rpc("set_quest_status", {
        quest_id: reverse.id,
        new_status: "in_progress",
      })
    ).error,
    "The sender cannot accept their own reverse quest.",
  );
  assert.ok(
    (
      await maker
        .from("quests")
        .insert({
          couple_id: worldId,
          created_by: userIds[1],
          title: "Forged creator",
          description: "Must be rejected",
          category: "coffee",
          reward: 50,
        })
    ).error,
    "A creator cannot impersonate their partner.",
  );
  checked(
    await maker.rpc("set_quest_status", {
      quest_id: reverse.id,
      new_status: "in_progress",
    }),
  );
  checked(
    await maker.rpc("set_quest_status", {
      quest_id: reverse.id,
      new_status: "completed",
    }),
  );
  assert.equal(
    checked(
      await player
        .from("quests")
        .select("status")
        .eq("id", reverse.id)
        .single(),
    ).status,
    "completed",
  );
  checked(await player.rpc("share_location", { lat: 14.55, lng: 121.04 }));
  assert.equal(
    checked(
      await maker.from("profiles").select("*").eq("id", userIds[1]).single(),
    ).sharing_location,
    true,
  );
  checked(await player.rpc("share_location", { lat: null, lng: null }));
  assert.equal(
    checked(
      await maker.from("profiles").select("*").eq("id", userIds[1]).single(),
    ).latitude,
    null,
  );
  const anonymous = createClient(url, publicKey, options);
  assert.ok((await anonymous.from("quests").select("*")).error);
  console.log(
    "PASS: real signup, pairing, both quest directions, recipient-only completion, creator-forgery rejection, Realtime and location revocation.",
  );
} finally {
  if (channel) await player.removeChannel(channel);
  if (worldId)
    checked(await admin.from("quests").delete().eq("couple_id", worldId));
  for (const id of userIds) checked(await admin.auth.admin.deleteUser(id));
  if (worldId) checked(await admin.from("couples").delete().eq("id", worldId));
  maker.realtime.disconnect();
  player.realtime.disconnect();
  admin.realtime.disconnect();
  console.log("Disposable test accounts, missions and world removed.");
}
