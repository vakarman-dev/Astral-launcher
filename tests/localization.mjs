// Check the smallest supported window with every shipped language.
import { chromium } from "playwright";
import { preview } from "vite";
import { readFile, mkdir } from "node:fs/promises";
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
const page = await browser.newPage({ viewport: { width: 820, height: 510 } });
const failures = [];
page.on("pageerror", (e) => failures.push(e.message));
const main = page.locator("main");
const ui = (label, scope = main) =>
  scope.getByRole("button", { name: label, exact: true }).first();
page.setDefaultTimeout(7500);
async function check(title) {
  const mismatch = await page.evaluate(() => {
    const targets = document.querySelectorAll(
      "main,main header, .section-head, .workshop .tabs, .theme-tools, dialog[open] .modal, .profiles, .dock, .instance-edit, .mode-row, .editor-page, .gallery-search, .model-builder, .model-builder .controls > small, .legacy-note",
    );
    return Array.from(targets)
      .filter((e) => e.scrollWidth - e.clientWidth > 1)
      .map((e) => [e.className || e.tagName, e.scrollWidth - e.clientWidth]);
  });
  if (mismatch.length) {
    failures.push([title, mismatch]);
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + "/" + title + ".png" });
  }
}
try {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".dock").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const c = JSON.parse(localStorage.config);
    Object.assign(c.settings, {
      motion: false,
      language: "ru",
      theme: "light",
      accent: "#7658E8",
    });
    localStorage.config = JSON.stringify(c);
  });
  await page.reload();
  await page.locator(".dock").waitFor();
  for (const lang of ["ru", "de", "fr", "es", "pl", "uk", "ja", "en"]) {
    const t = JSON.parse(
      await readFile(
        new URL("../src/locales/" + lang + ".json", import.meta.url),
        "utf8",
      ),
    );
    await page.locator("nav button").nth(10).click();
    await page.locator(".prefs select").first().selectOption(lang);
    assert.equal(await page.locator("html").getAttribute("lang"), lang);
    for (const key of [
      "home",
      "library",
      "catalog",
      "downloads",
      "accounts",
      "cosmetics",
      "studio",
      "addons",
      "backups",
      "history",
      "settings",
      "logs",
      "about",
    ]) {
      await ui(t[key], page.locator("nav")).click();
      if (key === "studio") await main.locator(".workshop").waitFor();
      if (key === "backups") await main.locator(".world-layout").waitFor();
      await check(lang + "-" + key);
      if (key === "studio") {
        await ui(t.newMesh).click();
        await main.locator(".model-builder").waitFor();
        await check(lang + "-builder");
        await ui(t.studio, page.locator("nav")).click();
        await ui(t.texture).click();
        await main.locator(".pixel-board").waitFor();
        await check(lang + "-texture");
      }
      if (key === "logs") {
        await ui(t.gameLog).click();
        await main.locator(".game-report").waitFor();
        await check(lang + "-gameLog");
      }
      if (key === "library") {
        await ui(t.create).click();
        await check(lang + "-create");
      }
      if (key === "accounts") {
        await ui(t.newProfile).click();
        await check(lang + "-profile");
        await page.keyboard.press("Escape");
      }
      if (key === "cosmetics") {
        await ui(t.import).click();
        await check(lang + "-import");
        await page.keyboard.press("Escape");
      }
    }
    await ui(t.themes, page.locator(".bar")).click();
    await check(lang + "-theme");
  }
  console.log(JSON.stringify(failures));
  assert.deepEqual(failures, []);
  console.log(
    "PASS · eight languages at 820 × 510, main pages, Studio tools, forms, dialogs and custom themes",
  );
} finally {
  await browser.close();
  await server.close();
}
