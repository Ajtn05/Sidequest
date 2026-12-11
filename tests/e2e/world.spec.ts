import { test, expect, type Page } from "@playwright/test";
async function navigate(page: Page, name: string) {
  await page.getByRole("button", { name: new RegExp("^" + name) }).click();
}
async function togglePlaces(page: Page) {
  if ((page.viewportSize()?.width || 0) < 681)
    await page.getByRole("button", { name: "Our places", exact: true }).click();
}
test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.title.startsWith("shared places"))
    await page.route("https://tiles.openfreemap.org/styles/liberty", (route) =>
      route.fulfill({
        json: {
          version: 8,
          sources: {},
          layers: [{ id: "background", type: "background" }],
        },
      }),
    );
  else if (!testInfo.title.startsWith("map controls"))
    await page.route("https://tiles.openfreemap.org/**", (route) =>
      route.abort(),
    );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Map & quests",
  );
  if ((page.viewportSize()?.width || 0) < 681)
    await page.getByRole("button", { name: "Quests", exact: true }).click();
});
test("create, accept, complete and persist a mission", async ({ page }) => {
  await page.getByRole("button", { name: "Create a quest" }).click();
  await page
    .getByLabel("What’s the mission?")
    .fill("Deliver a handwritten love note");
  await page
    .getByLabel("The little details")
    .fill("One tiny note, a whole lot of love.");
  await page
    .getByRole("button", { name: "Little surprise", exact: true })
    .click();
  await page.getByLabel("Where’s the adventure?").fill("Our favorite place");
  await page.getByLabel("A little extra motivation").selectOption("75");
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  const card = page
    .locator(".quest-card")
    .filter({ hasText: "Deliver a handwritten love note" });
  await expect(card).toBeVisible();
  await card.click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Google Maps" }),
  ).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=Our+favorite+place",
  );
  await expect(
    page.getByRole("button", { name: "Accept mission", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Try the recipient view" }).click();
  await page
    .getByRole("button", { name: "Accept mission", exact: true })
    .click();
  await card.click();
  await expect(page.getByRole("dialog")).toContainText("MISSION IN PROGRESS");
  await page
    .getByRole("button", { name: "Mission complete", exact: true })
    .click();
  await expect(card).toHaveCount(0);
  await page.getByRole("tab", { name: /Completed/ }).click();
  await expect(card).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  if ((page.viewportSize()?.width || 0) < 681)
    await page.getByRole("button", { name: "Quests", exact: true }).click();
  await page.getByRole("tab", { name: /Completed/ }).click();
  await expect(card).toBeVisible();
  await navigate(page, "Our stats");
  await expect(page.locator(".stats-hero")).toContainText("225 love XP");
});
test("map controls, quest details and role switch work", async ({ page }) => {
  await expect(page.locator(".quest-marker")).toHaveCount(3, {
    timeout: 40000,
  });
  await expect(page.locator(".quest-marker .lucide-flag")).toHaveCount(3);
  await page
    .locator(".quest-card")
    .filter({ hasText: "Bring her coffee" })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Jess");
  await expect(
    page.getByRole("button", { name: "Try the recipient view" }),
  ).toHaveCSS("margin-top", "0px");
  await page.getByRole("button", { name: "Show on our map" }).click();
  await expect(page.locator(".modal-backdrop")).toHaveCount(0);
  await expect(page.locator(".map-info-card")).toBeVisible();
  await page.getByRole("button", { name: "Close map card" }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Recenter map", exact: true }).click();
  await page.getByRole("button", { name: "Create a quest" }).click();
  await page.getByLabel("What’s the mission?").fill("Meet me right here");
  await page
    .getByLabel("The little details")
    .fill("I picked a little place just for us.");
  await page.getByRole("button", { name: "Drop a pin on the map" }).click();
  await expect(page.locator(".pick-instruction")).toBeVisible();
  await page
    .locator(".maplibregl-canvas")
    .click({ position: { x: 160, y: 190 } });
  await expect(page.getByRole("dialog")).toContainText("Pin placed");
  await expect(page.getByLabel("What’s the mission?")).toHaveValue(
    "Meet me right here",
  );
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  await expect(page.locator(".quest-marker")).toHaveCount(4);
  await page.getByRole("button", { name: /Playing as Jess/ }).click();
  await expect(
    page.getByRole("button", { name: /Playing as Alex/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create a quest" }),
  ).toBeVisible();
});
test("either player can send quests and only the recipient can complete them", async ({
  page,
}) => {
  await page.getByRole("button", { name: /Playing as Jess/ }).click();
  await page.getByRole("button", { name: "Create a quest" }).click();
  await expect(page.locator(".quest-target")).toHaveText("For Jess");
  await page.getByLabel("What’s the mission?").fill("A quest from Alex");
  await page
    .getByLabel("The little details")
    .fill("Bring a cup of tea, please.");
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  const card = page
    .locator(".quest-card")
    .filter({ hasText: "A quest from Alex" });
  await expect(card).toContainText("For Jess");
  await page
    .getByRole("combobox", { name: "Quest recipient" })
    .selectOption("received");
  await expect(card).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Quest recipient" })
    .selectOption("sent");
  await expect(card).toBeVisible();
  await card.click();
  await expect(
    page.getByRole("button", { name: "Accept mission", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("dialog")).toContainText("Waiting for Jess");
  await page.getByRole("button", { name: "Try the recipient view" }).click();
  await expect(page.getByRole("dialog")).toContainText("Alex");
  await page
    .getByRole("button", { name: "Accept mission", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Quest recipient" })
    .selectOption("received");
  await expect(card).toContainText("From Alex");
  await card.click();
  await page
    .getByRole("button", { name: "Mission complete", exact: true })
    .click();
  await expect(card).toHaveCount(0);
  await page.getByRole("tab", { name: /Completed/ }).click();
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: /Playing as Jess/ }).click();
  await page
    .getByRole("combobox", { name: "Quest recipient" })
    .selectOption("sent");
  await expect(card).toBeVisible();
});
test("settings explain opt-in sharing and do not request location in demo", async ({
  page,
}) => {
  await navigate(page, "World settings");
  const toggle = page.getByRole("switch", { name: "Share my location" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(page.locator(".error-toast")).toContainText("Sign in and pair");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await page.getByRole("switch", { name: "Mission sounds" }).click();
  await expect(
    page.getByRole("switch", { name: "Mission sounds" }),
  ).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Close dialog" }).click();
});
test("account setup, archive navigation and responsive layout", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "connect a Supabase project",
  );
  await page.getByRole("button", { name: "Keep exploring the demo" }).click();
  await navigate(page, "Quest Log");
  await expect(page.getByRole("heading", { name: "Quest Log" })).toBeVisible();
  await expect(page.locator(".log-row")).toHaveCount(5);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
test("dialogs close with Escape and restore focus", async ({ page }) => {
  const button = page.getByRole("button", { name: "Create a quest" });
  await button.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("shared places support unpinned ideas, map placement, and removal", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await togglePlaces(page);
  await button("Add a place").click();
  await button("Date idea").click();
  await page.getByLabel("Name", { exact: true }).fill("Sunday picnic");
  await page.getByLabel("A little note").fill("Bring strawberries");
  await button("Save date idea").click();
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toContainText("Location undecided");
  await togglePlaces(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await togglePlaces(page);
  await page.getByRole("button", { name: /Sunday picnic/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Bring strawberries");
  await button("Edit place").click();
  await button("Choose a spot on the map").click();
  await page
    .locator(".maplibregl-canvas")
    .click({ position: { x: 150, y: 185 } });
  await button("Memory").click();
  await button("Save memory").click();
  await page.getByLabel("Show pins on the map").uncheck();
  await expect(page.locator(".place-marker")).toHaveCount(0);
  await page.getByLabel("Show pins on the map").check();
  await togglePlaces(page);
  await button("Memory · Sunday picnic").click();
  await button("Remove place").click();
  await button("Remove").click();
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toContainText("Add a place");
  await expect(page.locator(".place-marker")).toHaveCount(0);
});

test("shared places and quests can be filtered independently on the map", async ({
  page,
}) => {
  await page.evaluate(() => {
    localStorage.setItem(
      "sidequest-demo-places-v1",
      JSON.stringify(
        ["favorite", "date", "plan", "memory"].map((kind, index) => ({
          id: "filter-test-" + kind,
          couple_id: "demo",
          kind,
          title: "Test " + kind,
          note: "",
          longitude: 121.048 + index * 0.001,
          latitude: 14.5515,
        })),
      ),
    );
  });
  await page.reload({ waitUntil: "domcontentloaded" });

  const toggle = page.getByRole("button", { name: "Map filters", exact: true });
  const filters = page.getByRole("region", { name: "Map filters" });
  const saved = page.locator(".place-marker");
  const quests = page.locator(".quest-marker");
  const players = page.locator(".player-marker");
  await expect(saved).toHaveCount(4);
  await expect(quests).toHaveCount(3);
  await expect(players).toHaveCount(2);
  await toggle.click();
  for (const [name, kind] of [
    ["Favorite spots", "favorite"],
    ["Date ideas", "date"],
    ["Planned dates", "plan"],
    ["Memories", "memory"],
  ]) {
    const checkbox = filters.getByRole("checkbox", { name, exact: true });
    await checkbox.uncheck();
    await expect(saved).toHaveCount(3);
    await expect(page.locator(`.place-marker.place-${kind}`)).toHaveCount(0);
    await checkbox.check();
  }
  await filters
    .getByRole("checkbox", { name: "Quests", exact: true })
    .uncheck();
  await filters.getByRole("checkbox", { name: "Player locations" }).uncheck();
  await expect(quests).toHaveCount(0);
  await expect(players).toHaveCount(0);
  await expect(saved).toHaveCount(4);
  await filters.getByRole("checkbox", { name: "Favorite spots" }).uncheck();
  await filters.getByRole("checkbox", { name: "Show saved places" }).uncheck();
  await expect(saved).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await togglePlaces(page);
  await expect(page.getByLabel("Show pins on the map")).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: /Test favorite/ }),
  ).toBeVisible();
  await page.getByLabel("Show pins on the map").check();
  await expect(saved).toHaveCount(3);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(saved).toHaveCount(3);
  await expect(quests).toHaveCount(0);
  await expect(players).toHaveCount(0);

  await togglePlaces(page);
  await page.getByRole("button", { name: /Test favorite/ }).click();
  await page.getByRole("button", { name: "Show on map", exact: true }).click();
  await expect(saved).toHaveCount(4);
  await expect(quests).toHaveCount(0);
  await toggle.click();
  await filters.getByRole("button", { name: "Reset filters" }).click();
  await expect(quests).toHaveCount(3);
  await expect(players).toHaveCount(2);
});

test("shared places can be saved from a right click and establishment search", async ({
  page,
}) => {
  await page.locator(".maplibregl-canvas").waitFor();
  // Wait for the map's load event, which enables location interactions.
  await togglePlaces(page);
  await page.getByRole("button", { name: "Add a place", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Choose a spot on the map", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await togglePlaces(page);

  let pinX = 100;
  for (const kind of ["Favorite spot", "Date idea", "Memory"]) {
    await page
      .locator(".maplibregl-canvas")
      .click({ button: "right", position: { x: pinX, y: 140 } });
    pinX += 50;
    await page
      .getByRole("group", { name: "Save this location" })
      .getByRole("button", { name: kind, exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: kind, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Name", { exact: true }).fill(kind + " from map");
    await page
      .getByRole("button", { name: `Save ${kind.toLowerCase()}`, exact: true })
      .click();
    await togglePlaces(page);
    await expect(
      page.getByRole("button", {
        name: kind + " · " + kind + " from map",
        exact: true,
      }),
    ).toBeVisible();
  }

  await page.route("**/api/place-search?*", (route) =>
    route.fulfill({
      json: {
        features: [
          {
            properties: {
              name: "Corner Café",
              street: "11th Avenue",
              city: "Taguig",
            },
            geometry: { type: "Point", coordinates: [121.0533, 14.5512] },
          },
        ],
      },
    }),
  );
  await togglePlaces(page);
  await page.getByRole("button", { name: "Add a place", exact: true }).click();
  await page.getByLabel("Find an establishment").fill("Corner Café Taguig");
  await page.getByRole("button", { name: /Corner Café.*11th Avenue/ }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Corner Café",
  );
  await page
    .getByRole("button", { name: "Save favorite spot", exact: true })
    .click();
  await togglePlaces(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("button", {
      name: "Favorite spot · Corner Café",
      exact: true,
    }),
  ).toBeVisible();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sidequest-demo-places-v1") || "[]"),
  );
  expect(
    saved.find((place: { title: string }) => place.title === "Corner Café"),
  ).toMatchObject({
    latitude: 14.5512,
    longitude: 121.0533,
  });
});

test("quest establishment search can recover and save the selected location", async ({
  page,
}) => {
  let unavailable = true;
  await page.route("**/api/place-search?*", (route) => {
    if (unavailable) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        features: [
          {
            properties: { name: "Corner Café", city: "Taguig" },
            geometry: { type: "Point", coordinates: [121.0533, 14.5512] },
          },
        ],
      },
    });
  });
  await page
    .getByRole("button", { name: "Create a quest", exact: true })
    .click();
  await page.getByLabel("What’s the mission?").fill("Coffee at the café");
  await page.getByLabel("The little details").fill("Meet at noon");
  await page.getByLabel("Find an establishment").fill("Corner Café Taguig");
  await page.getByRole("button", { name: "Search establishments" }).click();
  await expect(page.getByRole("status")).toContainText("Search is unavailable");
  unavailable = false;
  await page.getByRole("button", { name: "Search establishments" }).click();
  await page
    .getByRole("button", { name: "Corner Café Taguig", exact: true })
    .click();
  await expect(page.getByLabel("Where’s the adventure?")).toHaveValue(
    "Corner Café",
  );
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const quests = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sidequest-demo-v1") || "[]"),
  );
  expect(
    quests.find(
      (quest: { title: string }) => quest.title === "Coffee at the café",
    ),
  ).toMatchObject({
    location_name: "Corner Café",
    latitude: 14.5512,
    longitude: 121.0533,
  });
  await page
    .locator(".quest-card")
    .filter({ hasText: "Coffee at the café" })
    .click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Google Maps" }),
  ).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=14.5512%2C121.0533",
  );
});

test("quests keep a Google Maps share link without a pin", async ({ page }) => {
  const url = "https://maps.app.goo.gl/Example123";
  await page
    .getByRole("button", { name: "Create a quest", exact: true })
    .click();
  await page.getByLabel("What’s the mission?").fill("Meet at the bakery");
  await page.getByLabel("The little details").fill("Pick up bread together.");
  await page.getByLabel("Find an establishment").fill(url);
  await page.getByRole("button", { name: "Attach Google Maps link" }).click();
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.locator(".quest-card").filter({ hasText: "Meet at the bakery" }),
  ).toContainText("Google Maps location");

  await page.reload({ waitUntil: "domcontentloaded" });
  await navigate(page, "Quest Log");
  const quest = page.getByRole("button", { name: /Meet at the bakery/ });
  await quest.click();
  const details = page.getByRole("dialog");
  await expect(
    details.getByRole("link", { name: "Google Maps" }),
  ).toHaveAttribute("href", url);
  await expect(
    details.getByRole("button", { name: "Show on our map" }),
  ).toHaveCount(0);
});

test("bottom map panels expand, switch, and collapse", async ({ page }) => {
  if ((page.viewportSize()?.width || 0) >= 681) {
    const questsPanel = page.getByRole("region", {
      name: "Quests",
      exact: true,
    });
    const placesPanel = page.getByRole("region", {
      name: "Our places",
      exact: true,
    });
    await expect(questsPanel).toBeVisible();
    await expect(placesPanel).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1500 });
    const mapBounds = await page.locator(".map-section").boundingBox();
    const questsBounds = await questsPanel.boundingBox();
    const placesBounds = await placesPanel.boundingBox();
    expect(placesBounds!.x).toBeGreaterThan(questsBounds!.x);
    expect(mapBounds!.height).toBeGreaterThan(500);
    expect(questsBounds!.y).toBeGreaterThanOrEqual(
      mapBounds!.y + mapBounds!.height,
    );
    await page
      .getByRole("button", { name: "Current mission", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Current mission", exact: true }),
    ).toBeVisible();
    await expect(questsPanel).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("button", { name: "Quests", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".desktop-map-panels")).toBeEmpty();
    return;
  }
  const quests = page.getByRole("button", { name: "Quests", exact: true });
  const places = page.getByRole("button", { name: "Our places", exact: true });
  const mission = page.getByRole("button", {
    name: "Current mission",
    exact: true,
  });
  await expect(quests).toHaveAttribute("aria-expanded", "true");
  await mission.click();
  await expect(
    page.getByRole("region", { name: "Current mission", exact: true }),
  ).toBeVisible();
  await expect(quests).toHaveAttribute("aria-expanded", "false");
  await places.click();
  await expect(mission).toHaveAttribute("aria-expanded", "false");
  await expect(quests).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByRole("region", { name: "Quests", exact: true }),
  ).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toBeVisible();
  await places.click();
  await expect(places).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".map-drawer:visible")).toHaveCount(0);
  expect(
    (await page.locator(".map-section").boundingBox())!.height,
  ).toBeGreaterThan(490);
  await quests.click();
  await expect(page.locator(".quest-card").first()).toBeVisible();
  await expect(page.locator(".map-legend")).toHaveCount(0);
  for (const button of [mission, quests, places]) {
    await expect(button).toHaveText("");
    const bounds = await button.boundingBox();
    expect(bounds?.width).toBeLessThanOrEqual(40);
    expect(bounds?.height).toBeLessThanOrEqual(40);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});

test("missing establishment icons render without style warnings", async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("could not be loaded"))
      warnings.push(message.text());
  });
  const icons = ["office", "swimming_pool", "brownfield", "lift_gate"];
  await page.route("https://tiles.openfreemap.org/styles/liberty", (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {
          establishments: {
            type: "geojson",
            attribution:
              '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            data: {
              type: "FeatureCollection",
              features: icons.map((icon, index) => ({
                type: "Feature",
                properties: { icon },
                geometry: {
                  type: "Point",
                  coordinates: [121.047 + index * 0.0002, 14.5515],
                },
              })),
            },
          },
        },
        layers: [
          { id: "background", type: "background" },
          {
            id: "establishments",
            type: "symbol",
            source: "establishments",
            layout: {
              "icon-image": ["get", "icon"],
              "icon-allow-overlap": true,
            },
          },
        ],
      },
    }),
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  await expect(page.locator(".map-loading")).toHaveCount(0);
  expect(warnings).toEqual([]);
  const info = page.locator(".maplibregl-ctrl-attrib-button");
  await expect(info).toHaveCount(1);
  await expect(info).toBeVisible();
  expect(
    await info.evaluate(
      (element) => getComputedStyle(element).backgroundRepeat,
    ),
  ).toBe("no-repeat");
  await info.click();
  await expect(page.locator(".maplibregl-ctrl-attrib-inner")).toBeHidden();
  await info.click();
  await expect(page.locator(".maplibregl-ctrl-attrib-inner")).toBeVisible();
  await navigate(page, "Our stats");
  await navigate(page, "Map & quests");
  await expect(page.locator(".map-loading")).toHaveCount(0);
  await expect(info).toHaveCount(1);
  await expect(info).toBeVisible();
});

test("desktop places show the five most recent with access to all", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width || 0) < 681,
    "Desktop recent-places area",
  );
  await page.evaluate(() =>
    localStorage.setItem(
      "sidequest-demo-places-v1",
      JSON.stringify(
        Array.from({ length: 6 }, (_, index) => ({
          id: "recent-" + index,
          couple_id: "demo",
          kind: "date",
          title: "Date idea " + index,
          note: "",
          latitude: null,
          longitude: null,
        })),
      ),
    ),
  );
  await page.reload();
  const places = page.getByRole("region", { name: "Our places", exact: true });
  await expect(
    places.getByRole("heading", { name: "Recent places" }),
  ).toBeVisible();
  await expect(places.locator(".places-list li")).toHaveCount(5);
  await expect(
    places.getByRole("button", { name: /Date idea 0/ }),
  ).toBeVisible();
  await expect(places.getByRole("button", { name: /Date idea 5/ })).toHaveCount(
    0,
  );
  await places
    .getByRole("button", { name: "Show all places", exact: true })
    .click();
  await expect(places.locator(".places-list li")).toHaveCount(6);
  await places
    .getByRole("button", { name: "Show recent", exact: true })
    .click();
  await expect(places.locator(".places-list li")).toHaveCount(5);
});

test("shared places pin cards and photo-backed date memories persist", async ({
  page,
}) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 20;
    canvas.height = 20;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#e99bb6";
    context.fillRect(0, 0, 20, 20);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const file = {
    name: "date-photo.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  };
  await togglePlaces(page);
  await page.getByRole("button", { name: "Add a place", exact: true }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("First picnic");
  await page.getByLabel("Date (optional)", { exact: true }).fill("2026-11-30");
  await page.getByLabel("A little note").fill("Strawberries in the park");
  await page.getByLabel("Add photos", { exact: true }).setInputFiles(file);
  await expect(page.getByAltText("New photo 1")).toBeVisible();
  await page
    .getByRole("button", { name: "Choose a spot on the map", exact: true })
    .click();
  await page
    .locator(".maplibregl-canvas")
    .click({ position: { x: 140, y: 100 } });
  await page.getByRole("button", { name: "Save memory", exact: true }).click();
  await togglePlaces(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page
    .getByRole("button", { name: "Memory · First picnic", exact: true })
    .click();
  await expect(page.locator(".map-info-card")).toContainText(
    "Strawberries in the park",
  );
  await expect(page.getByAltText("First picnic photo 1")).toBeVisible();
  const popup = page.locator(".sidequest-map-popup .maplibregl-popup-content");
  await expect(popup).toHaveCSS("padding", "0px");
  await expect(
    popup.getByRole("button", { name: "Show on map", exact: true }),
  ).toHaveCount(0);
  await expect(
    popup.getByRole("button", { name: "Edit place", exact: true }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Close map card" }).click();
  await navigate(page, "Memories");
  const card = page.locator(".memory-card").filter({ hasText: "First picnic" });
  await expect(card.locator('time[datetime="2026-11-30"]')).toBeVisible();
  await expect(card.getByAltText("First picnic photo 1")).toBeVisible();
  await page.reload();
  await navigate(page, "Memories");
  await expect(card.getByAltText("First picnic photo 1")).toBeVisible();
  await card.getByRole("button", { name: "Edit record", exact: true }).click();
  await page.getByRole("button", { name: "Remove saved photo 1" }).click();
  await page.getByRole("button", { name: "Save memory", exact: true }).click();
  await expect(card.getByAltText("First picnic photo 1")).toHaveCount(0);
});

test("completion optionally records a date with notes and a photo", async ({
  page,
}) => {
  await page.getByRole("button", { name: /Playing as Jess/ }).click();
  const card = page
    .locator(".quest-card")
    .filter({ hasText: "Bring her coffee" });
  await card.click();
  await page.getByLabel("Log this date in Memories").check();
  await page.getByLabel("Date", { exact: true }).fill("2026-12-02");
  await page
    .getByLabel("Notes", { exact: false })
    .fill("Coffee before our walk");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 10;
    canvas.height = 10;
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Add photos", { exact: true }).setInputFiles({
    name: "coffee.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await page
    .getByRole("button", { name: "Mission complete", exact: true })
    .click();
  await expect(page.locator(".modal-backdrop")).toHaveCount(0);
  await navigate(page, "Memories");
  const memory = page
    .locator(".memory-card")
    .filter({ hasText: "Bring her coffee" });
  await expect(memory).toContainText("Coffee before our walk");
  await expect(memory.locator('time[datetime="2026-12-02"]')).toBeVisible();
  await expect(memory.getByAltText("Bring her coffee photo 1")).toBeVisible();
  await page.reload();
  await navigate(page, "Memories");
  await expect(memory.getByAltText("Bring her coffee photo 1")).toBeVisible();
});

test("tablet bottom sections remain visible and photo types are validated", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(
    page.getByRole("region", { name: "Quests", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".players-hud")).toHaveCount(0);
  await expect(page.locator(".workspace-toolbar .create-button")).toHaveCount(
    0,
  );
  await navigate(page, "Memories");
  await page.getByRole("button", { name: "Log a date", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("New date");
  await page.getByLabel("Add photos", { exact: true }).setInputFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Choose JPG, PNG, or WebP photos.",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});

test("dated plans and light-bulb ideas can be saved without a pin", async ({
  page,
}) => {
  await togglePlaces(page);
  await page.getByRole("button", { name: "Add a place", exact: true }).click();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Dinner reservation");
  await page.getByLabel("Date (optional)", { exact: true }).fill("2026-12-20");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toContainText("Dinner reservation");
  await page.getByRole("button", { name: "Add a place", exact: true }).click();
  const idea = page.getByRole("button", { name: "Date idea", exact: true });
  await expect(idea.locator(".lucide-lightbulb")).toHaveCount(1);
  await idea.click();
  await page.getByLabel("Name", { exact: true }).fill("Try pottery");
  await page
    .getByRole("button", { name: "Save date idea", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toContainText("Try pottery");
  await page.reload({ waitUntil: "domcontentloaded" });
  await togglePlaces(page);
  await expect(
    page.getByRole("region", { name: "Our places", exact: true }),
  ).toContainText("Try pottery", { timeout: 15000 });
  const places = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sidequest-demo-places-v1") || "[]"),
  );
  expect(
    places.find(
      (place: { title: string }) => place.title === "Dinner reservation",
    ),
  ).toMatchObject({ kind: "plan", occurred_on: "2026-12-20" });
  await page
    .getByRole("region", { name: "Our places", exact: true })
    .getByRole("button", { name: /Dinner reservation/ })
    .click();
  const placeDetails = page.getByRole("dialog", { name: "Dinner reservation" });
  await expect(
    placeDetails.getByRole("button", { name: "Edit place" }),
  ).toHaveCSS("margin-top", "0px");
  await page
    .getByRole("button", { name: "Log this date", exact: true })
    .click();
  await page.getByLabel("Date (optional)", { exact: true }).fill("2026-12-20");
  await page.getByRole("button", { name: "Save memory", exact: true }).click();
  await navigate(page, "Memories");
  await expect(
    page
      .locator(".memory-card")
      .filter({ hasText: "Dinner reservation" })
      .locator('time[datetime="2026-12-20"]'),
  ).toBeVisible();
});

test("Planned dates saves a Google Maps share link and carries it into Memories", async ({
  page,
}) => {
  await page.route("**/api/place-search?*", (route) =>
    route.fulfill({ json: { features: [] } }),
  );
  const quests = page.getByRole("region", { name: "Quests", exact: true });
  const mobile = (page.viewportSize()?.width || 0) < 681;
  if (mobile)
    await page.getByRole("button", { name: "Map date plans" }).click();
  const mapPlans = page.getByRole("region", { name: /^Planned dates/ });
  await mapPlans.getByRole("button", { name: "Plan a date" }).click();
  const search = page.getByLabel("Find an establishment");
  await search.fill("Cafe in Taguig");
  await expect(
    page.getByRole("link", { name: "Search Google Maps" }),
  ).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=Cafe+in+Taguig",
  );
  await search.fill("https://maps.app.goo.gl.example.org/NotGoogle");
  await page.getByRole("button", { name: "Attach Google Maps link" }).click();
  await expect(
    page.getByText("Paste an HTTPS link from Google Maps."),
  ).toBeVisible();
  const link = "https://maps.app.goo.gl/Example123";
  await search.fill(link);
  await page.getByRole("button", { name: "Attach Google Maps link" }).click();
  const title = page.getByLabel("Title", { exact: true });
  await title.pressSequentially("Cafe date");
  await expect(title).toHaveValue("Cafe date");
  await expect(title).toBeFocused();
  const date = page.getByLabel("Date (optional)", { exact: true });
  await expect(date).toHaveValue("");
  await date.fill("2027-01-16");
  await page.getByRole("button", { name: "Clear date" }).click();
  await expect(date).toHaveValue("");
  await page.getByRole("button", { name: "Save plan" }).click();
  const plannedDate = mapPlans.getByRole("button", {
    name: /Cafe date Date undecided/,
  });
  await expect(plannedDate).toBeVisible();
  await plannedDate.click();
  await expect(
    page.getByRole("dialog", { name: "Edit planned date" }),
  ).toBeVisible();
  await expect(date).toHaveValue("");
  await page.getByRole("button", { name: "Close dialog" }).click();
  if (mobile)
    await page.getByRole("button", { name: "Quests", exact: true }).click();
  await quests
    .getByRole("combobox", { name: "Quest recipient" })
    .selectOption("received");
  await quests.getByRole("tab", { name: /^Completed/ }).click();
  await expect(quests.getByText("Cafe date")).toHaveCount(0);
  if (mobile)
    await page.getByRole("button", { name: "Map date plans" }).click();
  await expect(plannedDate).toBeVisible();

  await navigate(page, "Our stats");
  await expect(
    page
      .locator(".stats-grid > div")
      .filter({ hasText: "Planned dates" })
      .locator("strong"),
  ).toHaveText("1");
  await navigate(page, "Planned dates");
  const plans = page.getByRole("region", { name: "Planned dates" });
  await expect(
    plans.getByRole("link", { name: "Google Maps" }),
  ).toHaveAttribute("href", link);
  await page.reload({ waitUntil: "domcontentloaded" });
  await navigate(page, "Planned dates");
  await plans.getByRole("button", { name: "Log this date" }).click();
  await page.getByRole("button", { name: "Save memory" }).click();
  await expect(plans.getByText("Cafe date")).toHaveCount(0);
  await navigate(page, "Memories");
  const memory = page.getByRole("article").filter({ hasText: "Cafe date" });
  await expect(
    memory.getByRole("link", { name: "Google Maps" }),
  ).toHaveAttribute("href", link);
});

test("only the requester can delete an unaccepted quest", async ({ page }) => {
  await page
    .getByRole("button", { name: "Create a quest", exact: true })
    .click();
  await page.getByLabel("What’s the mission?").fill("Bring two croissants");
  await page.getByLabel("The little details").fill("From the bakery");
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  const quest = page
    .locator(".quest-card")
    .filter({ hasText: "Bring two croissants" });
  const dialog = page.getByRole("dialog", { name: "Bring two croissants" });
  const switchPlayer = page.getByRole("button", { name: /Demo · Playing as/ });
  await switchPlayer.click();
  await quest.click();
  await expect(
    dialog.getByRole("button", { name: "Accept mission" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Delete quest" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await switchPlayer.click();
  await quest.click();
  await dialog.getByRole("button", { name: "Delete quest" }).click();
  await dialog.getByRole("button", { name: "Keep quest" }).click();
  await dialog.getByRole("button", { name: "Delete quest" }).click();
  await dialog.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(quest).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" });
  if ((page.viewportSize()?.width || 0) < 681)
    await page.getByRole("button", { name: "Quests", exact: true }).click();
  await expect(page.locator(".quest-card").first()).toBeVisible();
  await expect(quest).toHaveCount(0);
});

test("place editing keeps focus while typing and filters recent places by type", async ({
  page,
}) => {
  await togglePlaces(page);
  const places = page.getByRole("region", { name: "Our places" });
  await places.getByRole("button", { name: "Add a place" }).click();
  await page.getByRole("button", { name: "Date idea", exact: true }).click();
  const name = page.getByLabel("Name", { exact: true });
  await name.pressSequentially("Try a pottery class");
  await expect(name).toHaveValue("Try a pottery class");
  await expect(name).toBeFocused();
  await page.getByRole("button", { name: "Save date idea" }).click();
  const type = places.getByRole("combobox", { name: "Place type" });
  await type.selectOption("favorite");
  await expect(places.getByText("Try a pottery class")).toHaveCount(0);
  await expect(places.getByText("No places of this type yet.")).toBeVisible();
  await type.selectOption("date");
  await expect(places.getByText("Try a pottery class")).toBeVisible();
});

test("plans and memories can be deleted from their own tabs, whitespace quests are rejected, and wordmark returns home", async ({
  page,
}) => {
  // Whitespace-only quest validation
  await page.getByRole("button", { name: "Create a quest" }).click();
  await page.getByLabel("What’s the mission?").fill("   ");
  await page.getByLabel("The little details").fill("   ");
  await page.getByRole("button", { name: "Send a little adventure" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Enter a title for this quest.",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();

  // Create and delete a plan directly from Planned dates tab
  await navigate(page, "Planned dates");
  await expect(page).toHaveURL(/\?tab=plans$/);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { level: 1, name: "Planned dates" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Plan a date", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Sunset ferry ride");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  const planCard = page
    .locator(".memory-card")
    .filter({ hasText: "Sunset ferry ride" });
  await expect(planCard).toBeVisible();
  await planCard
    .getByRole("button", { name: "Edit plan", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete plan", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(planCard).toHaveCount(0);

  // Create and delete a memory directly from Memories tab
  await navigate(page, "Memories");
  await page.getByRole("button", { name: "Log a date", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Rainy ramen night");
  await page.getByRole("button", { name: "Save memory", exact: true }).click();
  const memoryCard = page
    .locator(".memory-card")
    .filter({ hasText: "Rainy ramen night" });
  await expect(memoryCard).toBeVisible();
  await memoryCard
    .getByRole("button", { name: "Edit record", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete memory", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(memoryCard).toHaveCount(0);

  // Clicking wordmark returns to Map & quests and clears ?tab
  await page.getByRole("link", { name: "Sidequest home" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Map & quests" }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/\?tab=/);
  await expect(
    page.getByRole("button", { name: "Reset map orientation to north" }),
  ).toBeVisible();
});
