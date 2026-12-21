import { hour, type World, type Entry } from "./world/sim";
import { place } from "./world/land";
import { weatherNames } from "./world/species";
import { foxMood } from "./world/actions";
import { humanMood } from "./world/human";
import { energyWord, moodWord } from "./world/feelings";
export function check(raw: string) {
  const s = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^["“]|["”]$/g, "");
  if (
    !s ||
    s.length > 140 ||
    s.split(/\s+/).length >= 16 ||
    /[\n\r<>"“”]|http|www\.|\p{Extended_Pictographic}|\b(model|AI)\b|[.!?]\s+\S/iu.test(
      s,
    )
  )
    return;
  return s;
}
export class Voice {
  next = 0;
  skip = 0;
  busy = false;
  label = "Local";
  /** Requests sent to a model, and how many of those came back without a usable line. */
  turns = 0;
  failures = 0;
  /** World time of the last usable rewrite; 0 when there has not been one. */
  lastTurn = 0;
  pending?: {
    e: Entry;
    context: string;
    priority: number;
    expires: number;
    index: number;
    worldTime: number;
    human?: boolean;
  };
  constructor(
    public replace: (e: Entry, line: string) => void,
    public env = process.env,
    public request = fetch,
  ) {}
  offer(w: World, e: Entry) {
    if (
      e.type !== "thought" ||
      (!this.env.OPENCODE_API_KEY && !this.env.GROQ_API_KEY)
    )
      return;
    const a = w.animals.find((a) => a.id === e.id);
    const h = a ? undefined : w.humans.find((hm) => hm.id === e.id);
    if (!a && !h) return;
    const entity = a ?? h!;
    const priority = a
      ? w.fox === e.id
        ? 3
        : ["Fleeing", "Hunting", "Nursing", "Caching"].includes(a.act)
          ? 2
          : 1
      : ["Fleeing", "Defending", "Building", "Hunting"].includes(entity.act)
        ? 2
        : 1;
    if (
      priority === 1 ||
      (this.pending &&
        this.pending.priority >= priority &&
        this.pending.expires > w.time)
    )
      return;
    const mood = a ? foxMood(w, a) : humanMood(w, h!);
    this.pending = {
      e,
      priority,
      index: 0,
      expires: w.time + 48,
      worldTime: w.time,
      human: !a,
      context: [
        a ? a.kind : `Human (${h!.role})`,
        entity.doing || entity.act,
        a ? place(a) : h!.here,
        Math.floor(hour(w)) + "h",
        weatherNames[w.weather],
        "Belly " + Math.round(entity.food),
        "Rest " + Math.round(entity.energy),
        "Social " + Math.round(entity.social),
        "Curiosity " + Math.round(entity.wonder),
        "Comfort " + Math.round(entity.comfort),
        "Mood " + moodWord(mood) + " " + Math.round(mood * 100) + "%",
        "Feeling " + energyWord(entity.energy, w.origin + w.time),
        "Safety " + Math.round(entity.safety),
        ...(entity.refusal ? ["Last refused: " + entity.refusal] : []),
        ...entity.memory.slice(0, 1),
      ].join(", "),
    };
  }
  async pump(w: World, now: number) {
    const job = this.pending;
    if (this.busy || !job || this.next > now || job.expires < w.time) return;
    this.pending = undefined;
    const oc = this.env.OPENCODE_API_KEY,
      g = this.env.GROQ_API_KEY;
    if (!oc || now < this.skip) job.index = 2;
    if (job.index === 2 && !g) return;
    const i = job.index,
      model = [
        "nemotron-3.5-lightning-free",
        "muse-ember-1.1-free",
        "openai/gpt-oss-20b",
      ][i];
    const messages = [
      {
        role: "system",
        content: job.human
          ? "Think as this villager in first person. Give one plain sensory sentence under sixteen words. No quotes, emoji, technology or explanations."
          : "Think as this wild animal in first person. Give one plain sensory sentence under sixteen words. No quotes, emoji, technology or explanations.",
      },
      { role: "user", content: job.context },
    ];
    this.next = now + 12000;
    this.busy = true;
    this.turns++;
    let ok = false;
    try {
      const res = await this.request(
        i === 2
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://opencode.ai/inference/openai/v1/" +
              (i === 1 ? "responses" : "chat/completions"),
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + (i === 2 ? g : oc),
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(8500),
          body: JSON.stringify(
            i === 1
              ? { model, input: messages }
              : {
                  model,
                  messages,
                  ...(i === 2
                    ? { reasoning_effort: "low", max_tokens: 80 }
                    : {}),
                },
          ),
        },
      );
      if ([403, 429].includes(res.status) && i < 2) this.skip = now + 1800000;
      if (res.ok) {
        const json = await res.json();
        const s = check(
          i === 1
            ? (json.output?.find((v: any) => v.type === "message")?.content?.[0]
                ?.text ?? "")
            : (json.choices?.[0]?.message?.content ?? ""),
        );
        if (s) {
          this.replace(job.e, s);
          this.label = model;
          this.lastTurn = job.worldTime;
          this.failures = 0;
          ok = true;
          return;
        }
      }
    } catch {
    } finally {
      this.busy = false;
      if (!ok) this.failures++;
    }
    if (i < 2) {
      job.index++;
      this.pending = job;
    } else this.label = "Local";
  }
}
