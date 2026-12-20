// Real browser I/O against the production frontend. No launcher API stubs.
import { chromium } from "playwright";
import { preview } from "vite";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 0, strictPort: false },
});
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
});
const page = await browser.newPage({
  viewport: { width: 1180, height: 700 },
  acceptDownloads: true,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name, within = page) =>
  within.getByRole("button", { name, exact: true });
const click = async (name, within) => button(name, within).first().click();
const nav = async (name) => click(name, page.locator("nav"));
const modal = page.locator("dialog[open]").last();
const main = page.locator("main");
const getFile = async (act) => {
  const [dl] = await Promise.all([page.waitForEvent("download"), act()]);
  return {
    name: dl.suggestedFilename(),
    mimeType: "application/octet-stream",
    buffer: await readFile(await dl.path()),
  };
};
const choose = async (f) =>
  modal.locator('input[type="file"]').setInputFiles(f);
const paint = async (x, y) => {
  const board = await page.locator(".pixel-board canvas").boundingBox();
  await page.mouse.click(
    board.x + ((x + 0.5) * board.width) / 64,
    board.y + ((y + 0.5) * board.height) / 64,
  );
};
const pixel = async (x, y) =>
  page
    .locator(".pixel-board canvas")
    .evaluate(
      (el, [x, y]) =>
        Array.from(el.getContext("2d").getImageData(x, y, 1, 1).data),
      [x, y],
    );
const shot = async (label) => {
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/" + label + ".png" });
};
page.setDefaultTimeout(7500);
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".dock").waitFor();
  await page.evaluate(() => {
    const c = JSON.parse(localStorage.config);
    for (const k of ["theme", "speed", "dense", "notifyUpdates"])
      delete c.settings[k];
    c.settings.language = "en";
    c.settings.motion = false;
    c.settings.ram = 5120;
    localStorage.setItem("config", JSON.stringify(c));
  });
  await page.reload();
  await page.locator(".dock").waitFor();
  const settings = await page.evaluate(
    () => JSON.parse(localStorage.config).settings,
  );
  assert.equal(settings.ram, 5120);
  assert.equal(settings.theme, "dark");
  await click("Themes");
  await page.getByText("Astral Light", { exact: true }).click();
  await page.locator('[data-theme="light"]').waitFor();
  await shot("themes");
  const theme = await getFile(() => click("Export"));
  const payload = JSON.parse(theme.buffer);
  assert.equal(payload.appearance.accent, "#7658E8");
  assert(!("client" in payload.appearance));
  await page.getByText("Obsidian", { exact: true }).click();
  await page.locator('.theme-tools input[type="file"]').setInputFiles(theme);
  await page.locator('[data-theme="light"]').waitFor();
  await nav("Accounts");
  await click("Create profile");
  await modal.getByLabel("Nickname").fill("Orion");
  await click("Create", modal);
  await page.locator(".foot").getByText("Orion").waitFor();
  await click("Open", main);
  await page.locator(".local-profiles").waitFor();
  await click("Edit", main);
  await modal.getByLabel("Nickname").fill("Vega");
  await click("Save", modal);
  const profile = await getFile(() => click("Export", main));
  const data = JSON.parse(profile.buffer);
  assert.equal(data.name, "Vega");
  assert.equal(data.format, "astral.profile");
  assert(!("account" in data));
  await click("Import", main);
  await choose(profile);
  await page.locator(".foot").getByText("Vega (2)").waitFor();
  await page
    .locator(".local-card")
    .filter({ hasText: "Vega (2)" })
    .locator(".trigger")
    .click();
  await click("Delete", main);
  await click("Delete", modal);
  assert.equal(await page.locator(".local-card").count(), 1);
  await click("Use", main);
  await page.locator(".play").count();
  await nav("Home");
  await page.locator(".play").click();
  await page.locator(".ms").waitFor();
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.config).account),
    "",
  );
  await nav("Cosmetics");
  await page.locator(".tile").first().getByTitle("Favorite").click();
  await click("Favorites");
  assert.equal(await page.locator(".tile").count(), 1);
  await click("Favorites");
  await page
    .locator(".tile-body")
    .filter({ hasText: "Snowline" })
    .first()
    .click();
  const png = await getFile(() => click("PNG", modal));
  assert.equal(png.buffer.readUInt32BE(16), 64);
  assert.equal(png.buffer.readUInt32BE(20), 64);
  await click("Import", main);
  await click("Cape · PNG", modal);
  await choose(png);
  await modal.getByRole("alert").waitFor();
  assert(await button("Import", modal).isDisabled());
  await click("Skin · PNG", modal);
  await modal.getByLabel("Name", { exact: true }).fill("Polar");
  await click("Import", modal);
  await page.locator(".tile-body").filter({ hasText: "Polar" }).click();
  await click("Equip", modal);
  await nav("Studio");
  await page.locator(".viewport canvas").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".viewport canvas").width > 300,
  );
  await main.getByLabel("Model", { exact: true }).selectOption("slim");
  await click("Properties", main);
  await main.getByLabel("Position X").fill("1.5");
  await page.keyboard.press("Enter");
  await click("Create outfit", main);
  await modal.getByLabel("Name").fill("Night Sky");
  await click("Create", modal);
  await nav("Cosmetics");
  await click("Outfits", main);
  await click("Export outfit", main);
  const outfit = await getFile(() => click("Export", modal));
  const obj = JSON.parse(outfit.buffer);
  assert.equal(obj.look.slim, true);
  assert.equal(obj.look.transforms.hat.position[0], 1.5);
  assert(obj.preview.startsWith("data:image/png"));
  await click("Import", main);
  await choose(outfit);
  await page.waitForFunction(
    () => document.querySelectorAll(".set-row").length === 2,
  );
  await nav("Studio");
  await click("Export", main);
  const photo = await getFile(() => click("Export PNG", main));
  assert.equal(photo.buffer.readUInt32BE(16), 1536);
  assert(photo.buffer.length > 10000);
  await click("Texture", main);
  await page.locator(".pixel-board canvas").waitFor();
  const old = await pixel(10, 13);
  await click("Create", main);
  await paint(10, 13);
  const after = await pixel(10, 13);
  assert.notDeepEqual(after, old);
  await click("Undo");
  assert.deepEqual(await pixel(10, 13), old);
  await click("Redo");
  assert.deepEqual(await pixel(10, 13), after);
  await nav("Home");
  await click("Cancel", modal);
  await page.locator(".pixel-board").waitFor();
  await page.locator(".editor-page .trigger").click();
  const layers = await getFile(() => click("Save layered project", main));
  assert.equal(JSON.parse(layers.buffer).layers.length, 2);
  await page.locator(".editor-page .trigger").click();
  await click("Open layered project", main);
  await choose(layers);
  await modal.waitFor({ state: "hidden" });
  assert.deepEqual(await pixel(10, 13), after);
  await click("Save", main);
  await modal.getByLabel("Name").fill("Polar II");
  await click("Save", modal);
  await page.locator(".workshop").waitFor();
  await page.reload();
  await page.locator(".foot").getByText("Vega").waitFor();
  await nav("Studio");
  assert.equal(
    await main
      .getByLabel("Skin", { exact: true })
      .evaluate((el) => el.selectedOptions[0].textContent),
    "Polar II",
  );
  await click("In game", main);
  await modal
    .getByText("Select a Fabric instance for Minecraft 1.21.4.")
    .waitFor();
  await click("Cancel", modal);
  await click("Create accessory", main);
  await main.getByLabel("Name", { exact: true }).fill("Polar Prism");
  await main.getByLabel("Position X").fill("3.5");
  await page.keyboard.press("Enter");
  await click("Mirror copy along X", main);
  assert.equal(await main.getByLabel("Position X").inputValue(), "-3.5");
  await click("Undo", main);
  assert.equal(await main.getByLabel("Position X").inputValue(), "3.5");
  await click("Redo", main);
  await main.locator(".mesh-texture input[type=file]").setInputFiles(png);
  await main.getByLabel("U", { exact: true }).waitFor();
  await main.getByLabel("U", { exact: true }).fill("10");
  await page.keyboard.press("Enter");
  assert.equal(await main.getByLabel("W", { exact: true }).inputValue(), "54");
  await nav("Home");
  await click("Cancel", modal);
  await main.locator(".model-builder").waitFor();
  await click("Save a copy", main);
  await main.locator(".workshop:not(.model-builder)").waitFor();
  await nav("Cosmetics");
  await main.locator(".tile-body").filter({ hasText: "Polar Prism" }).click();
  const savedModel = await getFile(() => click("Export", modal));
  const mesh = JSON.parse(savedModel.buffer);
  assert.equal(mesh.format, "astral.cosmetic");
  assert.equal(mesh.item.parts.length, 4);
  assert.deepEqual(mesh.item.parts[3].uv, [10, 0, 54, 64]);
  const malformed = structuredClone(mesh);
  malformed.item.parts[0].center = [0, 0, 41];
  await click("Import", main);
  await choose({
    ...savedModel,
    buffer: Buffer.from(JSON.stringify(malformed)),
  });
  await modal.getByRole("alert").waitFor();
  assert(await button("Import", modal).isDisabled());
  await choose(savedModel);
  await modal.getByLabel("Name", { exact: true }).fill("Prism copy");
  await click("Import", modal);
  await main.locator(".tile-body").filter({ hasText: "Prism copy" }).waitFor();
  await nav("Instances");
  await click("Create instance", main);
  await page.locator("form input").fill("Comet");
  await page.locator("form select").selectOption("1.21.4");
  await page.locator("form textarea").fill("A custom Fabric instance");
  await click("Fabric", main);
  await click("Create", main);
  await page.locator("article.current .instance-label").click();
  await main.getByText("A custom Fabric instance").waitFor();
  await click("Mods", main);
  await main.locator(".mod-table").waitFor();
  await click("Resource packs", main);
  await click("Shaders", main);
  await click("Configuration", main);
  await nav("Studio");
  await click("In game", main);
  assert.equal(await modal.locator("select").innerText(), "Comet");
  await click("Cancel", modal);
  await main.locator(".trigger").first().focus();
  await page.keyboard.press("ArrowDown");
  await main.locator(".popup").waitFor();
  await page.keyboard.press("Escape");
  await main.locator(".popup").waitFor({ state: "hidden" });
  for (const [w, h] of [
    [820, 510],
    [1180, 700],
    [1620, 940],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    for (const theme of ["Astral Dark", "Astral Light", "Aurora", "Obsidian"]) {
      await click("Themes");
      await page.getByText(theme, { exact: true }).click();
      for (const name of [
        "Home",
        "Cosmetics",
        "Studio",
        "Accounts",
        "Instances",
        "Catalog",
        "Add-ons",
        "Backups",
        "History",
        "Console",
        "Settings",
        "Downloads",
        "About",
      ]) {
        await nav(name);
        if (name === "Studio") {
          await main.locator(".workshop").waitFor();
          await button("Create accessory", main).click({ trial: true });
        }
        if (name === "Backups") await main.locator(".world-layout").waitFor();
        const overflow = await main.evaluate(
          (el) => el.scrollWidth - el.clientWidth,
        );
        assert.ok(overflow <= 1, [name, theme, w, overflow].join(" "));
        if (w === 1180 && ["Home", "Studio"].includes(name))
          await shot(theme.replaceAll(" ", "-") + "-" + name);
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS · v0.1 migration, profiles, license gate, theme transfer, PNG validation, wardrobe, model editor, transfers, instance overview, transforms, 3D export, layered editing, persistence and responsive views",
  );
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-900));
  await shot("error");
  throw e;
} finally {
  await browser.close();
  await server.close();
}
