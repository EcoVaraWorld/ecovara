// A visitor can leave food, seed, or a message. The world takes the thing.
// A seated mind is told, and may go to it. The gift is not an order.
import { places } from "./places";
import { hasCode, hasLink, tidy, tidyName } from "./gifts";
import { addVillageStock, villagePlaces } from "./village";
import { feedNote, type Offering, type World } from "./sim";

const KINDS = ["food", "seed", "message"] as const;
type Kind = (typeof KINDS)[number];

export function leaveOffering(
  w: World,
  input: { kind?: string; from?: string; text?: string; where?: string; for?: string },
): { ok: true; offering: Offering; line: string } | { ok: false; why: string } {
  const kind = String(input.kind || "") as Kind;
  if (!KINDS.includes(kind)) return { ok: false, why: "Choose food, seed, or a message." };
  const where = input.where === "village" ? "village" : input.where === "jungle" ? "jungle" : "";
  if (!where) return { ok: false, why: "Choose the jungle or the village." };
  const from = (tidyName(String(input.from || "")) || "A visitor").slice(0, 24);
  const text = tidy(String(input.text || ""));
  if (text && (hasLink(text) || hasCode(text) || text.length > 140))
    return { ok: false, why: "Keep it to one plain line, with no links." };
  if (kind === "message" && text.length < 2)
    return { ok: false, why: "Write a short message." };
  const forName = tidyName(String(input.for || "")).slice(0, 24);
  if (forName) {
    const known =
      w.animals.some((a) => a.dead === undefined && a.name.toLowerCase() === forName.toLowerCase()) ||
      w.humans.some((h) => h.dead === undefined && h.name.toLowerCase() === forName.toLowerCase());
    if (!known) return { ok: false, why: "Nobody living here is called " + forName + "." };
  }

  if (kind === "food" && where === "village") {
    addVillageStock(w.village, "food", 12);
  } else if (kind === "food") {
    const base = places.leafy.at;
    for (let i = 0; i < 3; i++) {
      w.food.push({
        x: base.x + (i - 1) * 1.6,
        z: base.z + 1.4,
        type: "fruit",
        ready: w.time,
      });
    }
  } else if (kind === "seed" && where === "village") {
    const beds = w.village.nodes.filter((n) => n.kind === "crops");
    const bed = beds.slice().sort((a, b) => a.amount - b.amount)[0];
    if (bed && bed.amount < bed.max) {
      bed.amount = Math.min(bed.max, bed.amount + 2);
      bed.tendedAt = w.time;
    } else {
      addVillageStock(w.village, "food", 6);
    }
  } else if (kind === "seed") {
    const base = places.leafy.at;
    for (let i = 0; i < 2; i++) {
      w.food.push({
        x: base.x + 2 + i * 1.5,
        z: base.z - 1.2,
        type: "fruit",
        ready: w.time,
      });
    }
  }

  const placeName = where === "village" ? villagePlaces.granary.name : places.leafy.name;
  const line =
    kind === "message"
      ? from + " left a message for the " + where + (forName ? ", for " + forName : "") + ': "' + text + '".'
      : kind === "seed"
        ? from + " left seed in Edge Gardens" + (text ? ' — "' + text + '"' : "") + "."
        : from +
          " left food " +
          (where === "village" ? "in the granary" : "near " + placeName) +
          (forName ? " for " + forName : "") +
          (text ? ' — "' + text + '"' : "") +
          ".";

  const offering: Offering = {
    id: "off-" + w.time + "-" + (w.serial + 1),
    kind,
    from,
    text,
    where,
    forName,
    at: w.time,
  };
  if (!w.offerings) w.offerings = [];
  w.offerings.push(offering);
  if (w.offerings.length > 12) w.offerings = w.offerings.slice(-12);

  const tell =
    (where === "village"
      ? w.humans.find((h) => h.dead === undefined)
      : w.animals.find((a) => a.id === w.fox && a.dead === undefined)) ||
    w.animals.find((a) => a.dead === undefined);
  if (tell && "kind" in tell) feedNote(w, tell, line);
  else if (tell) {
    w.events.push({ id: tell.id, text: line, at: w.time, type: "event", key: String(++w.serial) });
    w.feed.push({
      id: tell.id,
      kind: "Villager",
      name: tell.name,
      text: line,
      x: tell.x,
      z: tell.z,
      at: w.time,
      type: "event",
      key: String(w.serial),
    });
    if (w.feed.length > 30) w.feed = w.feed.slice(-30);
  }

  for (const seat of w.seats ?? []) {
    if (hears(seat.body, seat.name, offering)) seat.nextAt = Math.min(seat.nextAt, w.time + 5);
  }
  return { ok: true, offering, line };
}

function hears(body: "animal" | "human", name: string, gift: Offering) {
  if (gift.forName && gift.forName.toLowerCase() === name.toLowerCase()) return true;
  if (gift.where === "village" && body === "human") return true;
  if (gift.where === "jungle" && body === "animal") return true;
  return false;
}

/** Lines a mind should read. A gift is news, not a command. */
export function giftLines(w: World, body: "animal" | "human", name: string) {
  const fresh = (w.offerings ?? []).filter((g) => w.time - g.at < 600 && hears(body, name, g));
  if (!fresh.length) return "";
  const bits = fresh.slice(-3).map((g) => {
    if (g.kind === "message") return g.from + ' wrote: "' + g.text + '"';
    if (g.kind === "seed")
      return (
        g.from +
        " left seed " +
        (g.where === "village" ? "in Edge Gardens" : "near Bamboo Bend") +
        (g.text ? ' ("' + g.text + '")' : "") +
        "."
      );
    return (
      g.from +
      " left food " +
      (g.where === "village" ? "in the granary" : "near Bamboo Bend") +
      (g.text ? ' ("' + g.text + '")' : "") +
      "."
    );
  });
  return "Left by a visitor: " + bits.join(" ") + " This is not an order. You may go to it, eat, plant, answer, or ignore it.";
}
