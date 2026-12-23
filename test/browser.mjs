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
  const button = (name) =>
    name === "World clock"
      ? page.getByRole("button", { name: /^World clock/ })
      : page.getByRole("button", { name, exact: true });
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
    const dialog =
      name === "World clock"
        ? page.getByRole("dialog", { name: "World clock" })
        : page.getByRole("dialog", { name });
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
    } else if (name === "Region map") {
      await dialog.getByText("Hearth Square").click();
      await page.waitForTimeout(1500);
      await page.locator(".track").click();
    } else await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
  // Right-side region cluster: Village -> Timberedge details + villager follow -> Town Coming Soon -> Jungle
  await button("Village").click();
  await page.getByRole("button", { name: "Timberedge details" }).waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "data/village-square.jpg", quality: 92 });
  await page.getByRole("button", { name: "Timberedge details" }).click();
  const villageDialog = page.getByRole("dialog", { name: "Village" });
  await villageDialog.getByText("Timberedge", { exact: true }).waitFor();
  await villageDialog.getByText("Population", { exact: true }).waitFor();
  await villageDialog.locator(".demo-pill").filter({ hasText: "Women" }).waitFor();
  await villageDialog.locator(".build-row").filter({ hasText: "Village Granary" }).click();
  await page.locator(".building-inspector").getByText("Village Granary").waitFor();
  await page.getByRole("button", { name: "Close building inspector" }).click();
  await page.getByRole("button", { name: "Timberedge details" }).click();
  await villageDialog.getByRole("button", { name: /Arjun/ }).click();
  await page.locator(".caption").filter({ hasText: "Villager" }).waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "data/village.jpg", quality: 92 });
  assert.equal(await page.getByRole("button", { name: "Town", exact: true }).count(), 0);
  await button("Jungle").click();
  await page.locator(".caption").filter({ hasText: "Fox" }).waitFor();

  await button("Roadmap").click();
  const roadDialog = page.getByRole("dialog", { name: "Roadmap" });
  await roadDialog.getByText("5 of 8 live").waitFor();
  await page.keyboard.press("Escape");
  await roadDialog.waitFor({ state: "hidden" });
  const vRes = await page.request.get(base + "/api/village");
  assert.equal(vRes.status(), 200);
  const vJson = await vRes.json();
  assert.equal(vJson.name, "Timberedge");
  assert.ok(vJson.humans.length >= 4);
  const almanacRes = await page.request.get(base + "/api/almanac");
  assert.equal(almanacRes.status(), 200);
  assert.equal((await almanacRes.json()).villagePlaces.length, 6);
  const docsHtml = await (await page.request.get(base + "/docs")).text();
  assert.ok(docsHtml.includes("Timberedge"));
  assert.ok(docsHtml.includes("Hilltop Lookout"));
  assert.equal(docsHtml.includes("Reed Marsh"), false);
  assert.equal(docsHtml.includes("Fig Grove"), false);
  await button("Sound").click();
  await button("Mute").click();
  await button("Aerial view").click();
  await page.locator(".overview-tag.jungle").waitFor();
  await page.locator(".overview-tag.village").waitFor();
  assert.equal(await page.locator(".overview-tag.town").count(), 0);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: "data/aerial.jpg", quality: 90 });
  await button("Jungle").click();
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
