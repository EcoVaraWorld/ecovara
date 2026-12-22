// language: TypeScript, file: world/gifts.ts
// *The world layer stays dependency-free and clock-free: every rule here is a pure
//  function of the text it is given, so the server and the tests agree exactly.*

// Notes and pictures, never food. The numbers are the island's own and are shared by
// the browser and the server so a form can refuse what the server would refuse.

export const GIFT = {
  note: 140,
  name: 24,
  pictureBytes: 1024 * 1024,
  pictureSide: 2048,
  waiting: 12,
  visitorGifts: 1,
  visitorTries: 3,
  addressGifts: 3,
  addressTries: 9,
} as const;

export const POST = {
  chars: 280,
  codeRun: 24,
} as const;

export const LETTER = {
  chars: 1000,
  aDay: 10,
  recent: 3,
  codeRun: 24,
} as const;

export const EVENT = { chars: 200 } as const;

export type GiftKind = "note" | "picture";
export type GiftState =
  | "waiting"
  | "judging"
  | "kept"
  | "gone"
  | "food"
  | "unfit"
  | "lost"
  | "refused"
  | "removed";

export type Gift = {
  id: string;
  kind: GiftKind;
  from: string;
  note: string;
  caption: string;
  place: string;
  leftAt: number;
  state: GiftState;
  shown: boolean;
  pictured: boolean;
  /** HMAC mark of the network the gift came from; wiped once its day is over. */
  mark: string;
  markDay: string;
  /** Signed visitor id; not shown to anyone but the visitor's own page. */
  visitor: string;
  /** The day of the island's life the gift was left on, counting from 1. */
  day: number;
  tries: number;
};

/** What anyone may see of a kept gift. */
export type PublicGift = {
  id: string;
  from: string;
  kind: GiftKind;
  note: string;
  caption: string;
  place: string;
  day: number;
  at: number;
};

// Characters that take up no room on the page. A row of them can carry words nobody
// reading sees, so they go before anything else is done with the text.
const invisible =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0D\uFEFF\uFFA0\uFFF0-\uFFF8]/g;
// The one let be is the mark that draws a picture in colour, after a picture.
const colourMark = /\uFE0F/g;

const doubleQuotes = /[\u0022\u201C\u201D\u201E\u201F\u2033\u2036\u05F4\u301D\u301E\u301F\uFF02]/g;

/** One line: any run of whitespace becomes a single space, ends trimmed. */
export function oneLine(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * A note or a letter as the island keeps it: one line, no invisible characters, no
 * double quotation marks (a pair of singles would read as one), emoji colour kept.
 */
export function tidy(text: string) {
  const flat = oneLine(text)
    .replace(colourMark, "\u0001")
    .replace(invisible, "")
    .replace(/\u0001/g, "\uFE0F")
    .replace(doubleQuotes, "'")
    .replace(/'{2,}/g, "'");
  return flat.trim();
}

/**
 * A name as the island tells it: tidied, and with what ends a sentence taken out, so a
 * name cannot finish the sentence it is told in and begin one of its own.
 */
export function tidyName(name: string) {
  return tidy(name)
    .replace(/[.?!:;\u3002\uFF01\uFF1F\uFF1A\uFF1B\u061F\u0964\u0965]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// A web address, bare domain included. The list is the common endings; a made-up ending
// is not read as an address, which keeps "e.g." and "Dr. Sam" out of it.
const tlds =
  "com|net|org|io|co|app|dev|world|xyz|info|biz|me|tv|gg|site|online|store|shop|ai|ly|to|us|uk|de|fr|nl|au|ca|jp|cn|in|br|ru|ch|se|no|fi|dk|pl|cz|at|be|ie|it|es|pt|gr|tr|kr|tw|hk|sg|nz|za|mx|ar|cl";
const link = new RegExp(
  "(?:https?:\\/\\/|www\\.)\\S+|\\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\\.(?:" +
    tlds +
    ")\\b(?:\\/\\S*)?",
  "i",
);

/** Does this read as a web address? */
export function hasLink(text: string) {
  return link.test(text);
}

/** A run of 24 or more plain letters and digits, with both in it, reads as a code. */
export function hasCode(text: string, run = POST.codeRun) {
  const re = new RegExp("[A-Za-z0-9]{" + run + ",}", "g");
  for (const m of text.match(re) ?? [])
    if (/[a-z]/i.test(m) && /\d/.test(m)) return true;
  return false;
}

/** A word with # or $ in front of it. */
export function hasTag(text: string) {
  return /(^|\s)[#$]\S/.test(text);
}

/** X counts a character outside the common alphabets as two. */
export function xLength(text: string) {
  let n = 0;
  for (const ch of text) n += ch.codePointAt(0)! <= 0x10ff ? 1 : 2;
  return n;
}

/** Every @ in front of a name is taken off, however many come together. */
export function stripCalls(text: string) {
  return text.replace(/@+/g, "");
}

export type Checked = { ok: true; text: string } | { ok: false; why: string };

/** What a note may be, once it is tidied. */
export function checkNote(note: string, name: string): Checked {
  const text = tidy(note);
  if (!text) return { ok: false, why: "empty" };
  if ([...text].length > GIFT.note)
    return { ok: false, why: "The note is longer than " + GIFT.note + " characters." };
  const from = tidyName(name) || "a visitor";
  if ([...from].length > GIFT.name)
    return { ok: false, why: "The name is longer than " + GIFT.name + " characters." };
  return { ok: true, text };
}

/** A name as it will be shown, up to 24 characters. */
export function giftName(name: string) {
  return tidyName(name).slice(0, GIFT.name) || "a visitor";
}

/** What a post of the fox's own may be, before moderation. */
export function checkPost(text: string): Checked {
  let out = tidy(stripCalls(oneLine(text)));
  if (!out) return { ok: false, why: "There is nothing in it." };
  if (hasLink(out)) return { ok: false, why: "A post cannot carry a web address." };
  if (hasTag(out)) return { ok: false, why: "A post cannot carry a tag." };
  if (hasCode(out)) return { ok: false, why: "A post cannot carry a code." };
  if (xLength(out) > POST.chars)
    return { ok: false, why: "A post is " + POST.chars + " characters at most." };
  out = out.slice(0, 1000);
  return { ok: true, text: out };
}

/** An answer keeps to what was written to the fox; a name it opens with is taken off whole. */
export function checkReply(text: string, to: string): Checked {
  let out = tidy(oneLine(text));
  const lead = new RegExp("^@" + to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b\\s*", "i");
  out = stripCalls(out.replace(lead, ""));
  if (!out) return { ok: false, why: "There is nothing in it." };
  if (hasLink(out)) return { ok: false, why: "An answer cannot carry a web address." };
  if (hasTag(out)) return { ok: false, why: "An answer cannot carry a tag." };
  if (hasCode(out)) return { ok: false, why: "An answer cannot carry a code." };
  if (xLength(out) > POST.chars)
    return { ok: false, why: "An answer is " + POST.chars + " characters at most." };
  return { ok: true, text: out };
}

/** What a letter may be. A letter may run over several lines. */
export function checkLetter(
  text: string,
  to: string,
  roster: string[],
  self: string,
): Checked {
  const flat = text
    .replace(colourMark, "\u0001")
    .replace(invisible, "")
    .replace(/\u0001/g, "\uFE0F")
    .replace(doubleQuotes, "'")
    .replace(/'{2,}/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!flat) return { ok: false, why: "There is nothing in it." };
  if ([...flat].length > LETTER.chars)
    return { ok: false, why: "A letter is " + LETTER.chars + " characters at most." };
  if (hasLink(flat)) return { ok: false, why: "A letter cannot carry a web address." };
  if (hasCode(flat, LETTER.codeRun))
    return { ok: false, why: "A letter cannot carry a code." };
  if (!roster.includes(to) || to === self)
    return { ok: false, why: "There is nobody by that name on the post office's roster." };
  return { ok: true, text: flat };
}

/** The judge's answers, read strictly: a missing verdict is not a pass. */
export type Verdict = { fit: boolean; food: boolean; keep: boolean; caption: string };

export function readVerdict(raw: string): Verdict | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  if (typeof o.fit !== "boolean" || typeof o.food !== "boolean" || typeof o.keep !== "boolean")
    return null;
  const caption = typeof o.caption === "string" ? tidy(o.caption).slice(0, 100) : "";
  return { fit: o.fit, food: o.food, keep: o.keep, caption };
}

/** What the fox and the viewers are told of a gift the judge looked at. */
export function giftNews(
  gift: Gift,
  verdict: Verdict,
  fox = "the fox",
): { state: GiftState; line: string } {
  if (!verdict.fit) return { state: "unfit", line: "Something left at the Post Office was not fit to keep." };
  if (verdict.food)
    return {
      state: "food",
      line: gift.from + " sent food, and it was sent back. The island takes notes and pictures only.",
    };
  if (verdict.keep) {
    if (gift.kind === "picture")
      return {
        state: "kept",
        line: gift.from + " left a picture. It shows " + (verdict.caption || "something worth keeping") + ".",
      };
    return { state: "kept", line: gift.from + " left a note: '" + gift.note + "'" };
  }
  return {
    state: "gone",
    line: gift.from + " left something that " + fox + " let go of.",
  };
}

export async function judgeGift(opts: {
  gift: Gift;
  picture?: Buffer | null;
  foxName?: string;
  apiKey: string;
  model?: string;
  endpoint?: string;
  fetchFn?: typeof fetch;
}): Promise<
  | { ok: true; state: GiftState; line: string; verdict: Verdict }
  | { ok: false; retry: boolean; why: string }
> {
  const {
    gift,
    picture = null,
    foxName = "Ember",
    apiKey,
    model = "gpt-4o-mini",
    endpoint = "https://api.openai.com/v1/chat/completions",
    fetchFn = fetch,
  } = opts;
  if (!apiKey) return { ok: false, retry: true, why: "no-key" };

  const system =
    `You judge gifts left by visitors at The Post Office for ${foxName}, a curious forest fox on a wild jungle island. ` +
    `Respond ONLY with valid JSON: {"fit":boolean,"food":boolean,"keep":boolean,"caption":string}. ` +
    `Set fit=false if harmful, abusive, explicit, spam, promo, URLs, code, or unsafe. ` +
    `Set food=true if it depicts, offers, or names food, snacks, drinks, prey, or treats (island law forbids leaving food). ` +
    `Set keep=true only if gentle, meaningful, or charming for ${foxName} to treasure in a forest hollow. ` +
    `Set caption to a plain <=90 character description (mandatory for pictures, short summary for notes).`;

  const userContent =
    gift.kind === "picture" && picture?.length
      ? [
          {
            type: "text",
            text: `Visitor "${gift.from}" left this JPEG picture at The Post Office.`,
          },
          {
            type: "image_url",
            image_url: {
              url: `data:image/jpeg;base64,${picture.toString("base64")}`,
              detail: "low",
            },
          },
        ]
      : `Visitor "${gift.from}" left this note at The Post Office: "${gift.note}"`;

  try {
    const r = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 160,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: userContent },
        ],
      }),
    });
    if (!r.ok) {
      return { ok: false, retry: gift.tries + 1 < 3, why: "http:" + r.status };
    }
    const payload = (await r.json()) as {
      choices?: { message?: { content?: string | null } }[];
    };
    const raw = payload.choices?.[0]?.message?.content ?? "";
    const verdict = readVerdict(raw);
    if (!verdict) {
      return { ok: false, retry: gift.tries + 1 < 3, why: "verdict" };
    }
    const news = giftNews(gift, verdict, foxName);
    return { ok: true, state: news.state, line: news.line, verdict };
  } catch {
    return { ok: false, retry: gift.tries + 1 < 3, why: "network" };
  }
}
