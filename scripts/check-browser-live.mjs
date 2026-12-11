// Deliberate production smoke check. Creates and deletes its own QA users and world.
import { chromium, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
const origin = process.env.SIDEQUEST_URL;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!origin || !url || !token)
  throw new Error(
    "Set SIDEQUEST_URL, NEXT_PUBLIC_SUPABASE_URL, and SUPABASE_ACCESS_TOKEN.",
  );
const ref = new URL(url).hostname.split(".")[0];
const response = await fetch(
  `https://api.supabase.com/v1/projects/${ref}/api-keys`,
  { headers: { Authorization: `Bearer ${token}` } },
);
if (!response.ok) throw new Error(`Key access failed: ${response.status}`);
const keys = await response.json();
const admin = createClient(
  url,
  keys.find((k) => k.name === "service_role").api_key,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const users = [];
let browser;
function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}
try {
  const suffix = randomBytes(7).toString("hex");
  for (let i = 0; i < 2; i++) {
    const email = `sidequest-browser-${i}-${suffix}@example.com`,
      password = randomBytes(24).toString("base64url");
    const data = checked(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: i ? "Browser Player" : "Browser Maker" },
      }),
    );
    users.push({ id: data.user.id, email, password });
  }
  browser = await chromium.launch({
    headless: true,
    args: ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader"],
  });
  const pages = [];
  for (const user of users) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      permissions: ["geolocation"],
      geolocation: { latitude: 14.55, longitude: 121.04 },
    });
    // Maps have a separate rendering smoke check; this one isolates account and data flows.
    await context.route("https://tiles.openfreemap.org/**", (route) =>
      route.abort(),
    );
    const page = await context.newPage();
    pages.push(page);
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Email address").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Let’s play" }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "Pair with your partner",
      { timeout: 20000 },
    );
  }
  const [maker, player] = pages;
  await maker
    .getByRole("button", { name: "Create our world", exact: false })
    .click();
  await expect(maker.locator(".invite-result strong")).toBeVisible({
    timeout: 20000,
  });
  const invite = await maker.locator(".invite-result strong").innerText();
  await player.getByLabel("Invite code", { exact: true }).fill(invite);
  await player
    .getByRole("button", { name: "Join partner", exact: true })
    .click();
  await expect(player.getByRole("dialog")).toHaveCount(0, { timeout: 20000 });
  await maker.getByRole("button", { name: "Close dialog" }).click();
  await maker.getByRole("button", { name: "Create a quest" }).click();
  await maker.getByLabel("What’s the mission?").fill("Browser launch check");
  await maker
    .getByLabel("The little details")
    .fill("A disposable test of our two-player world.");
  await maker.getByRole("button", { name: "Send a little adventure" }).click();
  const playerCard = player
    .locator(".quest-card")
    .filter({ hasText: "Browser launch check" });
  await expect(playerCard).toBeVisible({ timeout: 15000 });
  await playerCard.click();
  await player
    .getByRole("button", { name: "Accept mission", exact: true })
    .click();
  await playerCard.click();
  await player
    .getByRole("button", { name: "Mission complete", exact: true })
    .click();
  await maker.getByRole("tab", { name: /Completed/ }).click();
  await expect(
    maker.locator(".quest-card").filter({ hasText: "Browser launch check" }),
  ).toBeVisible({ timeout: 15000 });
  await player.getByRole("button", { name: "Create a quest" }).click();
  await expect(player.locator(".quest-target")).toHaveText("For Browser Maker");
  await player.getByLabel("What’s the mission?").fill("Browser return quest");
  await player
    .getByLabel("The little details")
    .fill("A quest in the other direction.");
  await player.getByRole("button", { name: "Send a little adventure" }).click();
  const sent = player
    .locator(".quest-card")
    .filter({ hasText: "Browser return quest" });
  await sent.click();
  await expect(
    player.getByRole("button", { name: "Accept mission", exact: true }),
  ).toHaveCount(0);
  await expect(player.getByRole("dialog")).toContainText(
    "Waiting for Browser Maker",
  );
  await player.getByRole("button", { name: "Close dialog" }).click();
  await maker.getByRole("tab", { name: /Active quests/ }).click();
  const received = maker
    .locator(".quest-card")
    .filter({ hasText: "Browser return quest" });
  await expect(received).toBeVisible({ timeout: 15000 });
  await expect(received).toContainText("From Browser Player");
  await received.click();
  await maker
    .getByRole("button", { name: "Accept mission", exact: true })
    .click();
  await received.click();
  await maker
    .getByRole("button", { name: "Mission complete", exact: true })
    .click();
  await player.getByRole("tab", { name: /Completed/ }).click();
  await expect(
    player.locator(".quest-card").filter({ hasText: "Browser return quest" }),
  ).toBeVisible({ timeout: 15000 });
  await player
    .getByRole("button", { name: "World settings", exact: true })
    .click();
  await player.getByRole("switch", { name: "Share my location" }).click();
  await expect(
    player.getByRole("switch", { name: "Share my location" }),
  ).toHaveAttribute("aria-checked", "true", { timeout: 20000 });
  await player.getByRole("switch", { name: "Share my location" }).click();
  await expect(
    player.getByRole("switch", { name: "Share my location" }),
  ).toHaveAttribute("aria-checked", "false");
  console.log(
    "PASS: production sign-in, private pairing, mutual quest creation and completion, sender restrictions, live updates, and location controls.",
  );
} finally {
  if (browser) await browser.close();
  const ids = users.map((user) => user.id);
  if (ids.length) {
    const profiles = checked(
      await admin.from("profiles").select("couple_id").in("id", ids),
    );
    const worlds = [
      ...new Set(profiles.map((p) => p.couple_id).filter(Boolean)),
    ];
    for (const id of worlds)
      checked(await admin.from("quests").delete().eq("couple_id", id));
    for (const user of users)
      checked(await admin.auth.admin.deleteUser(user.id));
    for (const id of worlds)
      checked(await admin.from("couples").delete().eq("id", id));
  }
  admin.realtime.disconnect();
  console.log("Browser smoke-check data removed.");
}
