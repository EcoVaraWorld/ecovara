import test from "node:test";
import assert from "node:assert/strict";
import {
  GIFT,
  tidy,
  tidyName,
  oneLine,
  hasLink,
  hasCode,
  hasTag,
  xLength,
  stripCalls,
  checkNote,
  giftName,
  checkPost,
  checkReply,
  checkLetter,
  readVerdict,
  giftNews,
  judgeGift,
  type Gift,
} from "../world/gifts";
import {
  newVisitorId,
  seal,
  unseal,
  cookieHeader,
  parseCookies,
  networkOf,
  utcDay,
  markFor,
  jpegSize,
  stripJpeg,
} from "../visitors";
import { Store } from "../storage";

// A tiny well-formed JPEG: SOI, an APP1 (EXIF) block, SOF0 (10x20), SOS, EOI.
function jpeg(exif = "Exif\u0000\u0000GPS:here") {
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1, 0x00, 2 + 2 + exif.length]),
    Buffer.from([0x00, 0x00]),
    Buffer.from(exif, "latin1"),
  ]);
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x0a, 0x00, 0x14, 0x03, 0x01, 0x11,
    0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
  const scan = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof0, sos, scan, eoi]);
}

test("gift text: tidied to one line, invisible marks out, links and codes spotted", () => {
  assert.equal(oneLine("  a\n\n b\tc "), "a b c");
  assert.equal(
    tidy('  Hello\u200b "world"\u200b\n\nagain  '),
    "Hello 'world' again",
  );
  assert.equal(tidyName("Ada.\nByron?!"), "Ada Byron");
  assert.equal(giftName(""), "a visitor");
  assert.equal(giftName("x".repeat(40)).length, GIFT.name);
  assert.equal(hasLink("see example.com/docs"), true);
  assert.equal(hasLink("e.g. something"), false);
  assert.equal(hasCode("token abc123def456ghi789jkl012mno"), true);
  assert.equal(hasCode("abc123def456ghi789jkl012mno", 24), true);
  assert.equal(hasCode("short abc123"), false);
  assert.equal(hasTag("hi #fox"), true);
  assert.equal(hasTag("hi#fox"), false);
  assert.equal(stripCalls("@@@fox @hello"), "fox hello");
  assert.equal(xLength("fox"), 3);
  assert.equal(xLength("🦊"), 2);

  const note = checkNote('  a note with "quotes"\u200b ', "Rowan");
  assert.deepEqual(note, { ok: true, text: "a note with 'quotes'" });
  assert.deepEqual(checkNote("   ", "Rowan"), { ok: false, why: "empty" });
  assert.equal(checkNote("x".repeat(GIFT.note + 1), "Rowan").ok, false);
  assert.equal(checkNote("hi", "n".repeat(GIFT.name + 1)).ok, false);
});

test("posts, replies and letters keep to their own rules", () => {
  assert.equal(checkPost("Look at this https://x.test").ok, false);
  assert.equal(checkPost("a #tag here").ok, false);
  assert.equal(checkPost("key abc123def456ghi789jkl012mno").ok, false);
  const post = checkPost("@ember found a beetle in the bamboo");
  assert.deepEqual(post, { ok: true, text: "ember found a beetle in the bamboo" });
  assert.equal(checkPost("x".repeat(300)).ok, false);

  const reply = checkReply("this is fine", "ember");
  assert.deepEqual(reply, { ok: true, text: "this is fine" });
  assert.equal(checkReply("look www.example.com", "ember").ok, false);

  const roster = ["ember", "taro"];
  assert.equal(checkLetter("Dear Taro", "taro", roster, "ember").ok, true);
  assert.equal(checkLetter("Dear Taro", "ember", roster, "ember").ok, false);
  assert.equal(checkLetter("Dear Taro", "nobody", roster, "ember").ok, false);
  assert.equal(checkLetter("Hi http://a.test", "taro", roster, "ember").ok, false);
  assert.equal(checkLetter("", "taro", roster, "ember").ok, false);
});

test("the judge's verdict is read strictly and turned into news", () => {
  const gift = (patch: Partial<Gift> = {}): Gift => ({
    id: "g1",
    kind: "note",
    from: "Rowan",
    note: "a smooth stone",
    caption: "",
    place: "office",
    leftAt: 0,
    day: 1,
    state: "waiting",
    shown: true,
    pictured: false,
    mark: "",
    markDay: "",
    visitor: "v",
    tries: 0,
    ...patch,
  });
  assert.equal(readVerdict("not json"), null);
  assert.equal(
    readVerdict(JSON.stringify({ fit: true, food: false })),
    null,
  );
  const verdict = readVerdict(
    JSON.stringify({ fit: true, food: false, keep: true, caption: "  a  " }),
  );
  assert.deepEqual(verdict, { fit: true, food: false, keep: true, caption: "a" });

  assert.equal(giftNews(gift(), { fit: false, food: false, keep: false, caption: "" }).state, "unfit");
  assert.equal(giftNews(gift(), { fit: true, food: true, keep: false, caption: "" }).state, "food");
  const kept = giftNews(gift(), { fit: true, food: false, keep: true, caption: "" });
  assert.equal(kept.state, "kept");
  assert.match(kept.line, /Rowan left a note: 'a smooth stone'/);
  const pic = giftNews(
    gift({ kind: "picture", pictured: true }),
    { fit: true, food: false, keep: true, caption: "a red leaf" },
  );
  assert.match(pic.line, /It shows a red leaf\./);
  assert.equal(giftNews(gift(), { fit: true, food: false, keep: false, caption: "" }).state, "gone");
});

test("visitors: signed cookie ids, network folding and per-day address marks", () => {
  const secret = "test-secret-value";
  const id = newVisitorId();
  assert.match(id, /^[0-9a-f]{32}$/);
  const cookie = seal(secret, id);
  assert.equal(unseal(secret, cookie), id);
  assert.equal(unseal("other-secret", cookie), null);
  assert.equal(unseal(secret, cookie.slice(0, -1) + "x"), null);
  assert.equal(unseal(secret, undefined), null);
  assert.equal(unseal(secret, "nodot"), null);
  const header = cookieHeader(secret, id, true);
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Lax/);
  assert.match(header, /Secure/);
  assert.doesNotMatch(cookieHeader(secret, id, false), /Secure/);
  assert.equal(parseCookies(header.split(";").slice(0, 2).join(";"))["ecovara_visitor"], seal(secret, id));

  assert.equal(networkOf("203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf("2001:db8:4a2f:1:1234:5678:9abc:def0"), "2001:db8:4a2f:1");
  assert.equal(networkOf("2001:db8:4a2f:1::1"), "2001:db8:4a2f:1");
  assert.equal(networkOf(""), "");

  const day1 = utcDay(Date.UTC(2026, 0, 1, 12)),
    day2 = utcDay(Date.UTC(2026, 0, 2, 12));
  const mark = markFor(secret, "203.0.113.7", day1);
  assert.equal(mark, markFor(secret, "203.0.113.7", day1));
  assert.notEqual(mark, markFor(secret, "203.0.113.8", day1));
  assert.notEqual(mark, markFor(secret, "203.0.113.7", day2));
  assert.equal(markFor(secret, "", day1), "");
});

test("pictures: size read from the frame header, EXIF dropped, scan kept", () => {
  const raw = jpeg();
  assert.deepEqual(jpegSize(raw), { width: 20, height: 10 });
  assert.equal(jpegSize(Buffer.from("not a jpeg")), null);
  const clean = stripJpeg(raw);
  assert.ok(clean.length < raw.length);
  assert.equal(clean.includes(Buffer.from("GPS:here")), false);
  assert.deepEqual(jpegSize(clean), { width: 20, height: 10 });
  assert.deepEqual(clean.subarray(-6), Buffer.from([0x12, 0x34, 0x56, 0x78, 0xff, 0xd9]));
});

test("storage: gifts, counts, marks wiped with the day, and the world secret", () => {
  const store = new Store(":memory:");
  const s1 = store.secret();
  assert.ok(s1.length >= 32);
  assert.equal(store.secret(), s1);

  const mk = (id: string, patch: Partial<Gift> = {}) => ({
    id,
    kind: "note" as const,
    from: "Rowan",
    note: "hello",
    caption: "",
    place: "office",
    leftAt: 1000,
    day: 1,
    state: "waiting" as const,
    shown: true,
    pictured: false,
    mark: "markA",
    markDay: "2026-01-01",
    visitor: "vis1",
    tries: 0,
    ...patch,
  });
  store.addGift(mk("a"), null);
  store.addGift(mk("b", { leftAt: 2000, state: "kept", kind: "picture", pictured: true }), stripJpeg(jpeg()));
  store.addGift(mk("c", { visitor: "vis2", state: "refused" }), null);
  assert.equal(store.waitingCount(), 1);
  assert.equal(store.totalGifts(), 3);
  assert.equal(store.gift("a")!.note, "hello");
  assert.deepEqual(store.keptGifts().map((g) => g.id), ["b"]);
  assert.deepEqual(store.waitingGifts().map((g) => g.id), ["a"]);
  assert.deepEqual(store.giftPicture("b"), stripJpeg(jpeg()));

  store.attempt("vis1", "markA", "2026-01-01", 1500);
  store.attempt("vis1", "markA", "2026-01-01", 1600);
  const counts = store.giftCounts("vis1", "markA", "2026-01-01", 0);
  assert.equal(counts.visitorGifts, 2);
  assert.equal(counts.visitorTries, 2);
  assert.equal(counts.addressGifts, 2);
  assert.equal(counts.addressTries, 2);
  assert.equal(store.giftCounts("vis1", "markA", "2026-01-01", 1800).visitorGifts, 1);

  store.updateGift("a", { state: "kept", caption: "a stone" });
  assert.equal(store.gift("a")!.state, "kept");
  assert.equal(store.waitingCount(), 0);

  store.wipeMarks("2026-01-02");
  assert.equal(store.gift("a")!.mark, "");
  assert.equal(store.gift("b")!.mark, "");

  const gone = store.removeGift("b");
  assert.equal(gone!.state, "removed");
  assert.equal(store.gift("b")!.note, "");
  assert.equal(store.gift("b")!.shown, false);
  assert.equal(store.giftPicture("b"), null);
  assert.equal(store.removeGift("missing"), null);
  store.db.close();
});

test("gifts judge: note/picture verdicts, food rejection, and retry behavior", async () => {
  const store = new Store(":memory:");
  const noteGift: Gift = {
    id: "g-note",
    kind: "note",
    from: "Kiran",
    note: "A flat smooth river stone for your hollow.",
    caption: "",
    place: "office",
    leftAt: 1000,
    day: 1,
    state: "waiting",
    shown: true,
    pictured: false,
    mark: "m",
    markDay: "2026-01-01",
    visitor: "v1",
    tries: 0,
  };
  const picGift: Gift = {
    ...noteGift,
    id: "g-pic",
    kind: "picture",
    note: "",
    pictured: true,
    leftAt: 2000,
  };
  store.addGift(noteGift, null);
  store.addGift(picGift, stripJpeg(jpeg()));

  const resNote = await judgeGift({
    gift: noteGift,
    foxName: "Ember",
    apiKey: "test-key",
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  fit: true,
                  food: false,
                  keep: true,
                  caption: "a smooth river stone",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });
  assert.equal(resNote.ok, true);
  if (resNote.ok) {
    assert.equal(resNote.state, "kept");
    assert.ok(resNote.line.includes("Kiran left a note"));
    store.updateGift(noteGift.id, { state: resNote.state, caption: resNote.verdict.caption });
  }
  assert.deepEqual(store.keptGifts().map((g) => g.id), ["g-note"]);

  let sentImageUrl = "";
  const resPic = await judgeGift({
    gift: picGift,
    picture: store.giftPicture(picGift.id),
    foxName: "Ember",
    apiKey: "test-key",
    fetchFn: async (_url, init) => {
      const parsed = JSON.parse(String(init?.body || "{}")) as {
        messages: { role: string; content: unknown }[];
      };
      const parts = parsed.messages[1].content as { type: string; image_url?: { url: string } }[];
      sentImageUrl = parts[1]?.image_url?.url || "";
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  fit: true,
                  food: false,
                  keep: true,
                  caption: "sunlit moss on wet stones",
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    },
  });
  assert.ok(sentImageUrl.startsWith("data:image/jpeg;base64,"));
  assert.equal(resPic.ok, true);
  if (resPic.ok) assert.ok(resPic.line.includes("sunlit moss on wet stones"));

  const foodRes = await judgeGift({
    gift: noteGift,
    apiKey: "test-key",
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({ fit: true, food: true, keep: false, caption: "berries" }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
  });
  assert.equal(foodRes.ok && foodRes.state, "food");

  const errRetry = await judgeGift({
    gift: { ...noteGift, tries: 0 },
    apiKey: "test-key",
    fetchFn: async () => new Response("oops", { status: 502 }),
  });
  assert.deepEqual(errRetry, { ok: false, retry: true, why: "http:502" });

  const errStop = await judgeGift({
    gift: { ...noteGift, tries: 2 },
    apiKey: "test-key",
    fetchFn: async () => new Response("oops", { status: 502 }),
  });
  assert.deepEqual(errStop, { ok: false, retry: false, why: "http:502" });
  store.db.close();
});
