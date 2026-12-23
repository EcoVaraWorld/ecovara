// language: TypeScript, file: storage.ts
// *node:sqlite keeps the world, its diary and everything visitors left. The world row is
//  the same shape as before; the gift tables sit beside it so a save stays one transaction.*
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { create, hydrate, type World, type Entry } from "./world/sim";
import type { Gift, GiftKind, GiftState } from "./world/gifts";

type GiftRow = {
  id: string;
  kind: string;
  name: string;
  note: string;
  picture: Uint8Array | null;
  mark: string;
  mark_day: string;
  visitor: string;
  left_at: number;
  day: number;
  state: string;
  caption: string;
  place: string;
  shown: number;
  pictured: number;
  tries: number;
};

export class Store {
  db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(
      "PRAGMA journal_mode=WAL;" +
        "CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY,json TEXT);" +
        "CREATE TABLE IF NOT EXISTS diary(key INTEGER PRIMARY KEY,id INTEGER,at INTEGER,type TEXT,text TEXT);" +
        "CREATE INDEX IF NOT EXISTS by_animal ON diary(id,key);" +
        "CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);" +
        "CREATE TABLE IF NOT EXISTS gifts(" +
        "id TEXT PRIMARY KEY,kind TEXT NOT NULL,name TEXT NOT NULL DEFAULT ''," +
        "note TEXT NOT NULL DEFAULT '',picture BLOB,mark TEXT NOT NULL DEFAULT ''," +
        "mark_day TEXT NOT NULL DEFAULT '',visitor TEXT NOT NULL DEFAULT ''," +
        "left_at INTEGER NOT NULL,day INTEGER NOT NULL DEFAULT 0," +
        "state TEXT NOT NULL DEFAULT 'waiting',caption TEXT NOT NULL DEFAULT ''," +
        "place TEXT NOT NULL DEFAULT 'office',shown INTEGER NOT NULL DEFAULT 1," +
        "pictured INTEGER NOT NULL DEFAULT 0,tries INTEGER NOT NULL DEFAULT 0);" +
        "CREATE INDEX IF NOT EXISTS by_state ON gifts(state,left_at);" +
        "CREATE INDEX IF NOT EXISTS by_visitor ON gifts(visitor,left_at);" +
        "CREATE INDEX IF NOT EXISTS by_mark ON gifts(mark,mark_day);" +
        "CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "visitor TEXT NOT NULL,mark TEXT NOT NULL DEFAULT '',day TEXT NOT NULL,at INTEGER NOT NULL);" +
        "CREATE INDEX IF NOT EXISTS try_visitor ON attempts(visitor,at);" +
        "CREATE INDEX IF NOT EXISTS try_mark ON attempts(mark,day);",
    );
  }
  load(seed: string, origin: number): World {
    const row = this.db.prepare("select json from state where id=1").get();
    if (!row) return create(seed, origin);
    const s = JSON.parse(String(row.json));
    if (
      s.version !== 1 &&
      s.version !== 2 &&
      s.version !== 3 &&
      s.version !== 4 &&
      s.version !== 5
    )
      throw Error("Unrecognized world version. Save left intact.");
    const w = hydrate(s);
    if (!w.feed.length) {
      const byId = new Map(w.animals.map((a) => [a.id, a]));
      const past = this.db
        .prepare(
          "SELECT key,id,at,type,text FROM diary WHERE type='event' ORDER BY key DESC LIMIT 180",
        )
        .all() as unknown as Entry[];
      for (const e of past.reverse()) {
        if (
          /(Died|Gave birth|Hunted|Caught a|came across|Arrived|Raised an alarm|left a )/.test(
            e.text,
          )
        ) {
          const who = byId.get(e.id);
          if (who)
            w.feed.push({
              ...e,
              key: String(e.key),
              kind: who.kind,
              name: who.name,
            });
        }
      }
      if (w.feed.length > 30) w.feed = w.feed.slice(-30);
    }
    return w;
  }
  save(w: World) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const insert = this.db.prepare("INSERT INTO diary VALUES(?,?,?,?,?)");
      for (const e of w.events) insert.run(+e.key, e.id, e.at, e.type, e.text);
      this.db
        .prepare("INSERT OR REPLACE INTO state VALUES(1,?)")
        .run(JSON.stringify({ ...w, events: [] }));
      this.db.exec("COMMIT");
      w.events = [];
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  diary(w: World, id: number, before = Infinity) {
    const rows = this.db
      .prepare(
        "SELECT * FROM diary WHERE id=? AND key<? ORDER BY key DESC LIMIT 60",
      )
      .all(id, before) as unknown as Entry[];
    return [
      ...w.events.filter((e) => e.id === id && +e.key < before).reverse(),
      ...rows,
    ].slice(0, 60);
  }
  replace(w: World, e: Entry, line: string) {
    const a =
      w.animals.find((a) => a.id === e.id) ??
      w.humans.find((h) => h.id === e.id);
    if (a && a.thoughtAt === e.at) a.thought = line;
    e.text = line;
    this.db.prepare("UPDATE diary SET text=? WHERE key=?").run(line, +e.key);
  }
  /** The diary lines kept for a span of world time, oldest first. */
  diaryBetween(from: number, to: number): Entry[] {
    const rows = this.db
      .prepare("SELECT * FROM diary WHERE at>=? AND at<? ORDER BY key ASC")
      .all(from, to) as unknown as Entry[];
    return rows;
  }

  // ---- the world's own small facts, and the secret nothing else may see ----

  meta(key: string): string | null {
    const row = this.db.prepare("select value from meta where key=?").get(key) as
      | { value: string }
      | undefined;
    return row ? String(row.value) : null;
  }
  setMeta(key: string, value: string) {
    this.db
      .prepare("INSERT OR REPLACE INTO meta VALUES(?,?)")
      .run(key, value);
  }
  /** The secret the world makes for itself. It never leaves the database. */
  secret(): string {
    const had = this.meta("secret");
    if (had) return had;
    const made = randomBytes(32).toString("base64url");
    this.setMeta("secret", made);
    return made;
  }

  // ---- gifts ----

  private giftFrom(row: GiftRow): Gift {
    return {
      id: String(row.id),
      kind: String(row.kind) as GiftKind,
      from: String(row.name),
      note: String(row.note),
      caption: String(row.caption),
      place: String(row.place),
      leftAt: Number(row.left_at),
      state: String(row.state) as GiftState,
      shown: !!row.shown,
      pictured: !!row.pictured,
      mark: String(row.mark),
      markDay: String(row.mark_day),
      visitor: String(row.visitor),
      day: Number(row.day),
      tries: Number(row.tries),
    };
  }

  addGift(g: Gift, picture: Buffer | null) {
    this.db
      .prepare(
        "INSERT INTO gifts(id,kind,name,note,picture,mark,mark_day,visitor,left_at,day,state,caption,place,shown,pictured,tries)" +
          " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        g.id,
        g.kind,
        g.from,
        g.note,
        picture,
        g.mark,
        g.markDay,
        g.visitor,
        g.leftAt,
        g.day ?? 0,
        g.state,
        g.caption,
        g.place,
        g.shown ? 1 : 0,
        g.pictured ? 1 : 0,
        g.tries,
      );
  }
  gift(id: string): Gift | null {
    const row = this.db.prepare("select * from gifts where id=?").get(id) as
      | GiftRow
      | undefined;
    return row ? this.giftFrom(row) : null;
  }
  updateGift(id: string, patch: Partial<Gift>) {
    const g = this.gift(id);
    if (!g) return;
    const next = { ...g, ...patch };
    this.db
      .prepare(
        "UPDATE gifts SET name=?,note=?,caption=?,state=?,shown=?,pictured=?,tries=?,mark=?,mark_day=? WHERE id=?",
      )
      .run(
        next.from,
        next.note,
        next.caption,
        next.state,
        next.shown ? 1 : 0,
        next.pictured ? 1 : 0,
        next.tries,
        next.mark,
        next.markDay,
        id,
      );
  }
  giftPicture(id: string): Buffer | null {
    const row = this.db.prepare("select picture from gifts where id=?").get(id) as
      | { picture: Uint8Array | null }
      | undefined;
    return row?.picture ? Buffer.from(row.picture) : null;
  }
  listGifts(limit = 20): Gift[] {
    const rows = this.db
      .prepare("select * from gifts order by left_at desc limit ?")
      .all(limit) as unknown as GiftRow[];
    return rows.map((r) => this.giftFrom(r));
  }
  keptGifts(limit = 48): Gift[] {
    const rows = this.db
      .prepare("select * from gifts where state='kept' order by left_at desc limit ?")
      .all(limit) as unknown as GiftRow[];
    return rows.map((r) => this.giftFrom(r));
  }
  waitingGifts(): Gift[] {
    const rows = this.db
      .prepare("select * from gifts where state in ('waiting','judging') order by left_at asc")
      .all() as unknown as GiftRow[];
    return rows.map((r) => this.giftFrom(r));
  }
  waitingCount(): number {
    const row = this.db
      .prepare("select count(*) as n from gifts where state in ('waiting','judging')")
      .get() as { n: number };
    return Number(row.n);
  }
  totalGifts(): number {
    const row = this.db.prepare("select count(*) as n from gifts").get() as {
      n: number;
    };
    return Number(row.n);
  }
  /** The visitor's gifts in the last 24 hours, and the day's counts by address. */
  giftCounts(visitor: string, mark: string, day: string, since: number) {
    const n = (sql: string, ...args: (string | number)[]) =>
      Number((this.db.prepare(sql).get(...args) as { n: number }).n);
    return {
      visitorGifts: n(
        "select count(*) as n from gifts where visitor=? and left_at>? and state<>'refused'",
        visitor,
        since,
      ),
      visitorTries: n(
        "select count(*) as n from attempts where visitor=? and at>?",
        visitor,
        since,
      ),
      addressGifts: mark
        ? n(
            "select count(*) as n from gifts where mark=? and mark_day=? and state<>'refused'",
            mark,
            day,
          )
        : 0,
      addressTries: mark
        ? n("select count(*) as n from attempts where mark=? and day=?", mark, day)
        : 0,
    };
  }
  attempt(visitor: string, mark: string, day: string, at: number) {
    this.db
      .prepare("INSERT INTO attempts(visitor,mark,day,at) VALUES(?,?,?,?)")
      .run(visitor, mark, day, at);
  }
  /** A mark is for one day; once its day is over it is wiped from the gift. */
  wipeMarks(today: string) {
    this.db
      .prepare("UPDATE gifts SET mark='' WHERE mark<>'' AND mark_day<>?")
      .run(today);
  }
  /** Takes a gift off the island for good, keeping only what counting needs. */
  removeGift(id: string): Gift | null {
    const g = this.gift(id);
    if (!g) return null;
    if (g.state === "refused" || g.state === "removed") return g;
    this.db
      .prepare(
        "UPDATE gifts SET name='',note='',caption='',picture=NULL,state='removed',shown=0,pictured=0 WHERE id=?",
      )
      .run(id);
    return { ...g, from: "", note: "", caption: "", state: "removed", shown: false, pictured: false };
  }
}
