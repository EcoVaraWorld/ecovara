import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const base = process.env.URL || "http://127.0.0.1:8787";
  const state = await (await page.request.get(base + "/api/state")).json();
  assert.equal((await page.request.post(base + "/api/state")).status(), 405);
  await page.goto(base);
  await page.waitForSelector("#scene[data-ready=true]");
  await page.waitForSelector("nav");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: "data/forest.jpg", quality: 93 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const name of [
    "Vital signs",
    "Diary",
    "Memories",
    "Family",
    "Wildlife",
    "World pulse",
    "Region map",
    "About",
    "World clock",
  ]) {
    await button(name).focus();
    assert.ok(await button(name).getByRole("tooltip").isVisible(), name);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name });
    await dialog.waitFor();
    if (name === "Diary") await page.locator("article").first().waitFor();
    if (name === "World pulse") {
      await dialog.locator(".pulse-grid").waitFor();
      const txt = (await dialog.textContent()) || "";
      assert.ok(txt.includes("Living"));
      assert.equal(/(groq|opencode|gpt-oss|gemini|mistral)/i.test(txt), false);
    }
    if (name === "Wildlife") {
      await page.getByPlaceholder("Find an animal or species").fill("Elephant");
      await page.locator("details .row").first().click();
      await page.locator(".caption").filter({ hasText: "Elephant" }).waitFor();
      await button("Return to fox").click();
    } else await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
  const docsHtml = await (await page.request.get(base + "/docs")).text();
  assert.ok(docsHtml.includes("Hilltop Lookout"));
  assert.equal(docsHtml.includes("Reed Marsh"), false);
  assert.equal(docsHtml.includes("Fig Grove"), false);
  await button("Sound").click();
  await button("Mute").click();
  await button("Aerial view").click();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: "data/aerial.jpg", quality: 90 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".track").click();
  await page.waitForTimeout(2400);
  await page.screenshot({ path: "data/phone.jpg", quality: 90 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  assert.ok(
    (await (await page.request.get(base + "/api/health")).json()).time >
      state.time,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Live stream, panel navigation, animal follow, audio, aerial and mobile checks passed.",
  );
} finally {
  await browser.close();
}
