// language: TypeScript, file: visitors.ts
// *A visitor is a random id in a signed cookie, and an address is never written down:
//  only a mark made from its network and the day, signed with the world's own secret.*
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const COOKIE = "ecovara_visitor";
const YEAR = 365 * 24 * 3600;

/** A fresh visitor id: 128 random bits, hex. */
export function newVisitorId() {
  return randomBytes(16).toString("hex");
}

function mac(secret: string, text: string) {
  return createHmac("sha256", secret).update(text).digest("base64url");
}

/** The cookie value: the id, a dot, and a signature over it. */
export function seal(secret: string, id: string) {
  return id + "." + mac(secret, "visitor:" + id);
}

/** The id inside a cookie value, or null when the signature does not match. */
export function unseal(secret: string, value: string | undefined | null): string | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = value.slice(0, dot),
    sig = value.slice(dot + 1);
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  const want = Buffer.from(mac(secret, "visitor:" + id));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return id;
}

export function cookieHeader(
  secret: string,
  id: string,
  secure: boolean,
) {
  return (
    COOKIE +
    "=" +
    seal(secret, id) +
    "; Path=/; Max-Age=" +
    YEAR +
    "; HttpOnly; SameSite=Lax" +
    (secure ? "; Secure" : "")
  );
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (k) out[k] = part.slice(eq + 1).trim();
  }
  return out;
}

/**
 * The network a request came from: a whole IPv4 address, the first half of an IPv6 one
 * (/64), and an IPv4 written inside an IPv6 taken as the IPv4 it stands for.
 */
export function networkOf(raw: string | undefined): string {
  let ip = (raw || "").trim();
  if (!ip) return "";
  if (ip.startsWith("[")) ip = ip.slice(1, ip.indexOf("]"));
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) return mapped[1];
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return ip;
  if (ip.includes(":")) {
    const halves = ip.split("::");
    let head: string[];
    if (halves.length === 2) {
      const left = halves[0] ? halves[0].split(":") : [];
      const right = halves[1] ? halves[1].split(":") : [];
      head = left.concat(Array(Math.max(0, 4 - left.length - right.length)).fill("0")).concat(right);
    } else head = ip.split(":");
    return head
      .slice(0, 4)
      .map((h) => h.toLowerCase().replace(/^0+(?=.)/, ""))
      .join(":");
  }
  return ip;
}

/** The UTC day a moment falls in, as YYYY-MM-DD. */
export function utcDay(at: number) {
  return new Date(at).toISOString().slice(0, 10);
}

/** The mark for a network on a day. One network gives the same mark all day; nothing ties one day to the next. */
export function markFor(secret: string, network: string, day: string) {
  if (!network) return "";
  return createHmac("sha256", secret).update("mark:" + day + ":" + network).digest("hex");
}

/** The width and height of a JPEG, read from its own header; null when it is not one. */
export function jpegSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) return null;
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (i + 9 >= buf.length) return null;
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

/** A whole request line's best guess at the address, for a host behind a proxy. */
export function clientIp(headers: Record<string, string | string[] | undefined>, socket: string | undefined) {
  const raw = headers["cf-connecting-ip"] ?? headers["x-real-ip"] ?? headers["x-forwarded-for"];
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first) return String(first).split(",")[0].trim();
  return socket || "";
}

/**
 * The picture alone: every APP1-APP15 segment (EXIF, XMP, IPTC, Photoshop) is dropped,
 * so where and when it was taken, and on what, are left out. The scan and the frame data
 * are kept exactly as they came.
 */
export function stripJpeg(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const out: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1];
    if (marker === 0xda || marker === 0xd9) {
      out.push(buf.subarray(i));
      return Buffer.concat(out);
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(buf.subarray(i, i + 2));
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) break;
    if (!(marker >= 0xe1 && marker <= 0xef)) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return Buffer.concat(out);
}
