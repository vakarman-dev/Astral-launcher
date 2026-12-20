import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
});
try {
  const page = await browser.newPage({
    viewport: { width: 1180, height: 700 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = async (name) => button(name).click();
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".dock").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/home.png" });
  await page.locator(".play").click();
  await click("Войти через Microsoft");
  await page.locator("dialog").getByText("Настройки").click();
  await page.locator("select").selectOption("en");
  await click("Appearance");
  await page.getByRole("switch", { name: "Animations" }).click();
  await click("Collapse sidebar");
  await click("Expand sidebar");
  await page.keyboard.press("Control+n");
  await page.locator("form input").fill("Orbit");
  await page.locator("form select").selectOption("1.21.4");
  await click("Fabric");
  await click("Cover 2");
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/editor.png" });
  await click("Create");
  await page.locator("article.current").getByText("Orbit").waitFor();
  await page.locator("article.current").getByTitle("Favorite").click();
  await page.reload();
  await page.locator(".trigger").getByText("Orbit").waitFor();
  await click("Instances");
  await page.locator("article.current").getByTitle("Actions").click();
  await click("Edit");
  await page.locator("form input").fill("Orbit II");
  await click("Save");
  await page.locator("article.current").getByTitle("Actions").click();
  await click("Copy settings");
  assert.equal(await page.locator("article").count(), 3);
  await page.locator("article.current").click({ button: "right" });
  await click("Delete");
  await page.locator("dialog").getByText("Delete", { exact: true }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator("article").count(), 2);
  for (const [width, height] of [
    [820, 510],
    [1180, 700],
    [1600, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of [
      "Home",
      "Instances",
      "Catalog",
      "Downloads",
      "Accounts",
      "Settings",
      "Console",
      "About",
    ]) {
      await click(name);
      const overflow = await page
        .locator("main")
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      assert.ok(overflow <= 1, name + " overflow " + overflow);
      if (name === "About") {
        await click("Licenses");
        await page.waitForFunction(() =>
          document
            .querySelector("dialog textarea")
            ?.value.includes("Microsoft WebView2 SDK"),
        );
        await page.keyboard.press("Escape");
        await page.locator("dialog").waitFor({ state: "hidden" });
      }
      if (name === "Settings") {
        await click("Java & performance");
        if (process.env.SHOTS && width === 820)
          await page.screenshot({ path: process.env.SHOTS + "/settings.png" });
      }
    }
  }
  await click("Settings");
  for (const language of ["uk", "fr", "de", "es", "ja", "pl", "ru", "en"]) {
    await page.setViewportSize({ width: 820, height: 510 });
    await page.locator(".prefs select").selectOption(language);
    assert.equal(await page.locator("html").getAttribute("lang"), language);
    assert.ok(
      await page
        .locator("main")
        .evaluate((el) => el.scrollWidth === el.clientWidth),
      language,
    );
    await page.locator("nav button").first().click();
    assert.ok(
      await page
        .locator(".dock")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      language,
    );
    await page.locator("nav button").nth(10).click();
  }
  await page.evaluate(() => {
    localStorage.setItem("previous", localStorage.getItem("config"));
    localStorage.setItem("config", "{damaged");
  });
  await page.reload();
  await page.locator(".fatal .primary").waitFor();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("config")),
    "{damaged",
  );
  await page.locator(".fatal .primary").click();
  await page.locator(".dock").waitFor();
  assert.equal(
    await page.evaluate(() =>
      Object.keys(localStorage).some(
        (k) =>
          k.startsWith("unreadable-") && localStorage.getItem(k) === "{damaged",
      ),
    ),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS · navigation, settings, localization, persistence, recovery, license viewer, profile CRUD, 3 window sizes",
  );
} finally {
  await browser.close();
  await server.close();
}
