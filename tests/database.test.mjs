import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
const db = new PGlite({ extensions: { pgcrypto } });
const ids = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
];
let worldId, questId, invite;
async function asUser(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
before(async () => {
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create schema extensions;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;`,
  );
  const schema = await readFile(
    new URL("../supabase/schema.sql", import.meta.url),
    "utf8",
  );
  await db.exec(schema);
  for (let i = 0; i < ids.length; i++)
    await db.query("insert into auth.users values($1,$2)", [
      ids[i],
      JSON.stringify({ name: ["Jess", "Alex", "Outsider", "Other player"][i] }),
    ]);
});
after(async () => {
  await db.close();
});
test("mutual quests, migration preservation, recipient permissions and private pairing", async () => {
  await asUser(ids[0]);
  invite = (await db.query("select public.create_world() as code")).rows[0]
    .code;
  assert.match(invite, /^[A-F0-9]{12}$/);
  worldId = (
    await db.query("select couple_id from public.profiles where id=auth.uid()")
  ).rows[0].couple_id;
  await asUser(ids[1]);
  await db.query("select public.join_world($1)", [invite]);
  assert.equal(
    (await db.query("select count(*)::int as n from public.profiles")).rows[0]
      .n,
    2,
  );
  await assert.rejects(
    db.query("select public.create_world()"),
    /already belong/,
  );
  await asUser(ids[2]);
  assert.equal(
    (await db.query("select count(*)::int as n from public.profiles")).rows[0]
      .n,
    1,
  );
  await assert.rejects(
    db.query("select public.join_world($1)", [invite]),
    /invalid or expired/,
  );
  await asUser(ids[0]);
  await db.query(
    "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Bring coffee','Iced americano please','coffee',50)",
    [worldId, ids[0]],
  );
  questId = (await db.query("select id from public.quests")).rows[0].id;
  const legacyQuest = (
    await db.query("select * from public.quests where id=$1", [questId])
  ).rows[0];
  const migration = await readFile(
    new URL(
      "../supabase/migrations/202612080001_mutual_quests.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec("reset role");
  await db.exec(migration);
  await db.exec(migration); // Safe to retry without changing existing quest ownership or progress.
  await asUser(ids[0]);
  assert.deepEqual(
    (await db.query("select * from public.quests where id=$1", [questId]))
      .rows[0],
    legacyQuest,
  );
  await assert.rejects(
    db.query("select public.set_quest_status($1,'in_progress')", [questId]),
    /Only the recipient/,
  );
  await assert.rejects(
    db.query("update public.profiles set role='player' where id=auth.uid()"),
    /permission denied/,
  );
  await asUser(ids[2]);
  assert.equal(
    (await db.query("select count(*)::int as n from public.quests")).rows[0].n,
    0,
  );
  await db.query("select public.create_world()");
  await assert.rejects(
    db.query(
      "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Attack','Not allowed','coffee',50)",
      [worldId, ids[2]],
    ),
    /row-level security/,
  );
  await asUser(ids[1]);
  await db.query(
    "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Bring me tea','A quest for Jess','food',75)",
    [worldId, ids[1]],
  );
  const reverseQuest = (
    await db.query("select id from public.quests where created_by=$1", [ids[1]])
  ).rows[0].id;
  await assert.rejects(
    db.query("select public.set_quest_status($1,'in_progress')", [
      reverseQuest,
    ]),
    /Only the recipient/,
  );
  await assert.rejects(
    db.query(
      "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Forged','Wrong creator','coffee',50)",
      [worldId, ids[0]],
    ),
    /row-level security/,
  );
  await asUser(ids[0]);
  await db.query("select public.set_quest_status($1,'in_progress')", [
    reverseQuest,
  ]);
  await db.query("select public.set_quest_status($1,'completed')", [
    reverseQuest,
  ]);
  assert.equal(
    (
      await db.query("select status from public.quests where id=$1", [
        reverseQuest,
      ])
    ).rows[0].status,
    "completed",
  );
  await asUser(ids[2]);
  await assert.rejects(
    db.query("select public.set_quest_status($1,'in_progress')", [questId]),
    /not found/,
  );
  const unpairedWorld = (
    await db.query("select couple_id from public.profiles where id=auth.uid()")
  ).rows[0].couple_id;
  await assert.rejects(
    db.query(
      "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Alone','No partner','coffee',50)",
      [unpairedWorld, ids[2]],
    ),
    /row-level security/,
  );
  await asUser(ids[1]);
  await assert.rejects(
    db.query("select public.set_quest_status($1,'completed')", [questId]),
    /transition/,
  );
  await db.query("select public.set_quest_status($1,'in_progress')", [questId]);
  await db.query("select public.set_quest_status($1,'completed')", [questId]);
  const completed = (
    await db.query("select * from public.quests where id=$1", [questId])
  ).rows[0];
  assert.equal(completed.status, "completed");
  assert.ok(completed.completed_at);
  await assert.rejects(
    db.query("select public.set_quest_status($1,'completed')", [questId]),
    /transition/,
  );
  await assert.rejects(
    db.query("update public.quests set reward=250 where id=$1", [questId]),
    /permission denied/,
  );
  await db.query("select public.share_location(14.55,121.04)");
  await asUser(ids[0]);
  assert.equal(
    (
      await db.query(
        "select sharing_location from public.profiles where id=$1",
        [ids[1]],
      )
    ).rows[0].sharing_location,
    true,
  );
  await asUser(ids[1]);
  await db.query("select public.share_location(null,null)");
  const paused = (
    await db.query("select * from public.profiles where id=auth.uid()")
  ).rows[0];
  assert.equal(paused.sharing_location, false);
  assert.equal(paused.latitude, null);
  assert.equal(paused.longitude, null);
  await assert.rejects(
    db.query("select public.share_location(91,181)"),
    /Invalid coordinates/,
  );
  await db.exec("reset role;set role anon");
  await assert.rejects(
    db.query("select * from public.quests"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select public.create_world()"),
    /permission denied/,
  );
});

test("places are shared only within their world and date ideas can start unpinned", async () => {
  await db.exec("reset role");
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612080002_places.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const partnerId = crypto.randomUUID();
  await db.query("insert into auth.users values($1, '{}')", [partnerId]);
  await asUser(ids[3]);
  const {
    rows: [world],
  } = await db.query("select public.create_world() as invite");
  await asUser(partnerId);
  await db.query("select public.join_world($1)", [world.invite]);
  const {
    rows: [me],
  } = await db.query("select public.my_couple_id() as world_id");
  const {
    rows: [place],
  } = await db.query(
    "insert into public.places(couple_id,kind,title) values($1,'date','Picnic for two') returning id",
    [me.world_id],
  );
  await assert.rejects(
    db.query("update public.places set kind='memory' where id=$1", [place.id]),
    /check constraint/,
  );
  await asUser(ids[2]);
  assert.equal((await db.query("select * from public.places")).rows.length, 0);
  assert.equal(
    (await db.query("delete from public.places returning id")).rows.length,
    0,
  );
  await assert.rejects(
    db.query(
      "insert into public.places(couple_id,kind,title) values($1,'date','Picnic')",
      [me.world_id],
    ),
    /row-level security/,
  );
  await asUser(ids[3]);
  assert.equal(
    (
      await db.query(
        "update public.places set kind='memory', longitude=121, latitude=14 where id=$1 returning id",
        [place.id],
      )
    ).rows.length,
    1,
  );
  assert.equal(
    (
      await db.query("delete from public.places where id=$1 returning id", [
        place.id,
      ])
    ).rows.length,
    1,
  );
});

test("date records complete atomically and private photos stay within a couple", async () => {
  await db.exec("reset role");
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612080003_memories_photos.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612080003_memories_photos.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(`
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,created_at timestamptz not null default now());
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:2] $$;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612080004_private_photos.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612080004_private_photos.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(
    (await db.query("select public from storage.buckets")).rows[0].public,
    false,
  );
  await asUser(ids[0]);
  const {
    rows: [quest],
  } = await db.query(
    "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Dinner date','Meet at seven','date',50) returning id",
    [worldId, ids[0]],
  );
  await assert.rejects(
    db.query(
      "insert into public.places(couple_id,kind,title) values($1,'plan','Dinner')",
      [worldId],
    ),
    /check constraint/,
  );
  await db.query(
    "insert into public.places(couple_id,kind,title,occurred_on) values($1,'plan','Dinner','2026-12-20')",
    [worldId],
  );
  const photo = `${worldId}/${ids[1]}/${crypto.randomUUID()}.jpg`;
  await assert.rejects(
    db.query(
      "select public.complete_quest_with_memory($1,$2,current_date,'',array[]::text[])",
      [quest.id, crypto.randomUUID()],
    ),
    /recipient/,
  );
  await asUser(ids[1]);
  await db.query("select public.set_quest_status($1,'in_progress')", [
    quest.id,
  ]);
  await db.query(
    "insert into storage.objects(bucket_id,name) values('couple-photos',$1)",
    [photo],
  );
  const memoryId = crypto.randomUUID();
  await assert.rejects(
    db.query(
      "select public.complete_quest_with_memory($1,$2,current_date,'Notes',array['other-couple/photo.jpg'])",
      [quest.id, memoryId],
    ),
    /check constraint/,
  );
  assert.equal(
    (await db.query("select status from public.quests where id=$1", [quest.id]))
      .rows[0].status,
    "in_progress",
  );
  await db.query(
    "select public.complete_quest_with_memory($1,$2,'2026-12-01','Dinner and a walk',array[$3])",
    [quest.id, memoryId, photo],
  );
  assert.equal(
    (await db.query("select status from public.quests where id=$1", [quest.id]))
      .rows[0].status,
    "completed",
  );
  assert.equal(
    (
      await db.query(
        "select id from public.complete_quest_with_memory($1,$2,current_date,'retry',array[]::text[]) as id",
        [quest.id, crypto.randomUUID()],
      )
    ).rows[0].id,
    memoryId,
  );
  await asUser(ids[0]);
  const record = (
    await db.query("select * from public.places where id=$1", [memoryId])
  ).rows[0];
  assert.equal(record.note, "Dinner and a walk");
  assert.equal(record.latitude, null);
  assert.deepEqual(record.photos, [photo]);
  assert.equal(
    (await db.query("select * from storage.objects where name=$1", [photo]))
      .rows.length,
    1,
  );
  assert.equal(
    (
      await db.query("delete from storage.objects where name=$1 returning id", [
        photo,
      ])
    ).rows.length,
    0,
  );
  await assert.rejects(
    db.query(
      "insert into storage.objects(bucket_id,name) values('couple-photos',$1)",
      [`${worldId}/${ids[1]}/${crypto.randomUUID()}.jpg`],
    ),
    /row-level security/,
  );
  await assert.rejects(
    db.query("update public.places set quest_id=null where id=$1", [memoryId]),
    /permission denied/,
  );
  await asUser(ids[2]);
  assert.equal(
    (await db.query("select * from public.places where id=$1", [memoryId])).rows
      .length,
    0,
  );
  assert.equal(
    (await db.query("select * from storage.objects where name=$1", [photo]))
      .rows.length,
    0,
  );
  await assert.rejects(
    db.query(
      "select public.complete_quest_with_memory($1,$2,current_date,'',array[]::text[])",
      [quest.id, crypto.randomUUID()],
    ),
    /not found/,
  );
  await asUser(ids[0]);
  await db.query(
    "update public.places set photos='{}',note='Updated together' where id=$1",
    [memoryId],
  );
  assert.equal(
    (
      await db.query("delete from storage.objects where name=$1 returning id", [
        photo,
      ])
    ).rows.length,
    1,
  );
});

test("Google Maps links survive quest completion and allow favorites without coordinates", async () => {
  await db.exec("reset role");
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612080005_google_maps_links.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const link = "https://maps.app.goo.gl/Example123";
  await asUser(ids[0]);
  const {
    rows: [favorite],
  } = await db.query(
    "insert into public.places(couple_id,kind,title,maps_url) values($1,'favorite','Cafe',$2) returning id",
    [worldId, link],
  );
  await assert.rejects(
    db.query("update public.places set maps_url=null where id=$1", [
      favorite.id,
    ]),
    /check constraint/,
  );
  await assert.rejects(
    db.query(
      "update public.places set maps_url='https://google.com.evil.test/maps/place/foo' where id=$1",
      [favorite.id],
    ),
    /check constraint/,
  );
  const {
    rows: [quest],
  } = await db.query(
    "insert into public.quests(couple_id,created_by,title,description,category,reward,maps_url) values($1,$2,'Cafe date','Meet at noon','date',50,$3) returning id",
    [worldId, ids[0], link],
  );
  await asUser(ids[1]);
  await db.query("select public.set_quest_status($1,'in_progress')", [
    quest.id,
  ]);
  const memoryId = crypto.randomUUID();
  await db.query(
    "select public.complete_quest_with_memory($1,$2,current_date,'','{}')",
    [quest.id, memoryId],
  );
  const {
    rows: [memory],
  } = await db.query("select maps_url from public.places where id=$1", [
    memoryId,
  ]);
  assert.equal(memory.maps_url, link);
});

test("requesters can delete their own quests and plans can clear their date", async () => {
  await db.exec("reset role");
  const migration = await readFile(
    new URL(
      "../supabase/migrations/202612080006_quest_deletion_optional_plan_dates.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(migration);
  await db.exec(migration);
  await asUser(ids[0]);
  const {
    rows: [plan],
  } = await db.query(
    "insert into public.places(couple_id,kind,title) values($1,'plan','Picnic') returning id,occurred_on",
    [worldId],
  );
  assert.equal(plan.occurred_on, null);
  await asUser(ids[1]);
  await db.query(
    "update public.places set occurred_on=current_date where id=$1",
    [plan.id],
  );
  const cleared = await db.query(
    "update public.places set occurred_on=null where id=$1 returning occurred_on",
    [plan.id],
  );
  assert.deepEqual(cleared.rows, [{ occurred_on: null }]);

  for (const status of ["available", "in_progress", "completed"]) {
    await asUser(ids[0]);
    const {
      rows: [quest],
    } = await db.query(
      "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Pack a picnic','Bring lunch','date',50) returning id",
      [worldId, ids[0]],
    );
    await asUser(ids[1]);
    if (status !== "available") {
      await db.query("select public.set_quest_status($1,'in_progress')", [
        quest.id,
      ]);
    }
    const memoryId = crypto.randomUUID();
    if (status === "completed") {
      await db.query(
        "select public.complete_quest_with_memory($1,$2,current_date,'','{}')",
        [quest.id, memoryId],
      );
    }
    const removeQuest = () =>
      db.query("delete from public.quests where id=$1 returning id", [
        quest.id,
      ]);
    assert.deepEqual((await removeQuest()).rows, []);
    await asUser(ids[2]);
    assert.deepEqual((await removeQuest()).rows, []);
    await asUser(ids[0]);
    assert.deepEqual((await removeQuest()).rows, [quest]);
    if (status === "completed") {
      const memory = await db.query(
        "select id,quest_id from public.places where id=$1",
        [memoryId],
      );
      assert.deepEqual(memory.rows, [{ id: memoryId, quest_id: null }]);
    }
  }
});

test("migration 202612080007 cascades user deletion, widens Google Maps URLs, and restricts orphan cleanup", async () => {
  await db.exec("reset role");
  const migration = await readFile(
    new URL(
      "../supabase/migrations/202612080007_fk_cascade_and_maps_urls.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(migration);
  await db.exec(migration);

  await asUser(ids[0]);
  const validUrls = [
    "https://www.google.co.uk/maps/place/Cafe",
    "https://maps.google.com/?q=14.55,121.05",
    "https://maps.google.com.sg/?cid=123",
  ];
  for (const url of validUrls) {
    const { rows } = await db.query(
      "insert into public.places(couple_id,kind,title,maps_url) values($1,'favorite','Regional spot',$2) returning maps_url",
      [worldId, url],
    );
    assert.equal(rows[0].maps_url, url);
  }

  const invalidUrls = [
    "https://google.com.evil.test/maps/place/foo",
    "https://maps.google.com.evil.test/?q=1",
    "https://maps.app.goo.gl.example.org/NotGoogle",
    "http://www.google.com/maps/place/Cafe",
    "https://user:pass@www.google.com/maps/place/Cafe",
    "https://www.google.com:8443/maps/place/Cafe",
  ];
  for (const url of invalidUrls) {
    await assert.rejects(
      db.query(
        "insert into public.places(couple_id,kind,title,maps_url) values($1,'favorite','Bad spot',$2)",
        [worldId, url],
      ),
      /check constraint/,
    );
  }

  await assert.rejects(
    db.query("select public.cleanup_orphaned_photos()"),
    /permission denied/,
  );
  await db.exec("reset role;set role anon");
  await assert.rejects(
    db.query("select public.cleanup_orphaned_photos()"),
    /permission denied/,
  );

  await db.exec("reset role");
  const staleOrphan = `${worldId}/${ids[0]}/${crypto.randomUUID()}.jpg`;
  const freshOrphan = `${worldId}/${ids[0]}/${crypto.randomUUID()}.jpg`;
  const referencedOld = `${worldId}/${ids[0]}/${crypto.randomUUID()}.jpg`;
  await db.query(
    "insert into public.places(couple_id,kind,title,occurred_on,photos) values($1,'memory','Keep photo',current_date,array[$2])",
    [worldId, referencedOld],
  );
  await db.query(
    "insert into storage.objects(bucket_id,name,created_at) values('couple-photos',$1,now()-interval '48 hours'),('couple-photos',$2,now()),('couple-photos',$3,now()-interval '48 hours')",
    [staleOrphan, freshOrphan, referencedOld],
  );
  const cleanup = await db.query(
    "select public.cleanup_orphaned_photos() as deleted",
  );
  assert.equal(cleanup.rows[0].deleted, 1);
  const remaining = (
    await db.query(
      "select name from storage.objects where name = any($1::text[]) order by name",
      [[staleOrphan, freshOrphan, referencedOld]],
    )
  ).rows.map((row) => row.name);
  assert.deepEqual(remaining, [freshOrphan, referencedOld].sort());

  const creatorId = crypto.randomUUID();
  const recipientId = crypto.randomUUID();
  await db.query("insert into auth.users values($1,$2),($3,$4)", [
    creatorId,
    JSON.stringify({ name: "Cascade Maker" }),
    recipientId,
    JSON.stringify({ name: "Cascade Player" }),
  ]);
  await asUser(creatorId);
  const {
    rows: [createdWorld],
  } = await db.query("select public.create_world() as code");
  const cascadeCoupleId = (
    await db.query("select public.my_couple_id() as id")
  ).rows[0].id;
  await asUser(recipientId);
  await db.query("select public.join_world($1)", [createdWorld.code]);
  await asUser(creatorId);
  const {
    rows: [cascadeQuest],
  } = await db.query(
    "insert into public.quests(couple_id,created_by,title,description,category,reward) values($1,$2,'Cascade check','Should delete with user','coffee',50) returning id",
    [cascadeCoupleId, creatorId],
  );
  await db.exec("reset role");
  await db.query("delete from auth.users where id=$1", [creatorId]);
  assert.equal(
    (await db.query("select 1 from public.profiles where id=$1", [creatorId]))
      .rows.length,
    0,
  );
  assert.equal(
    (
      await db.query("select 1 from public.quests where id=$1", [
        cascadeQuest.id,
      ])
    ).rows.length,
    0,
  );
});
