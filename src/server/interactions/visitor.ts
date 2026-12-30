import { randomBytes } from "node:crypto";
import { getConfig } from "@/server/config/env";
import { readCookie, serializeCookie } from "@/server/http/cookies";
import { keyedHash } from "@/server/util/keyed-hash";

/** Long-lived random browser id (no personal data); only its keyed hash is stored. */
export const VISITOR_COOKIE = "ni_vid";
const VISITOR_MAX_AGE = 400 * 86_400;
const VID = /^[A-Za-z0-9_-]{22}$/;
/** Visitor of an interaction request: hashed browser id and network address. */
export type Visitor = {
  /** `v:<hash>` of the browser cookie (stable across visits). */
  key: string;
  ipHash: string;
  /** Set when the cookie had to be issued; the response must carry it. */
  setCookie: string | null;
};

/** Real client address: Cloudflare header first, then the nginx-provided one. */
export function clientIp(headers: Headers): string {
  return (headers.get("cf-connecting-ip") ?? headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim();
}

export function ipHash(headers: Headers): string {
  return keyedHash("ip", clientIp(headers));
}

/** Reads the visitor without issuing a cookie (page rendering). */
export function peekVisitorKey(headers: Headers): string | null {
  const vid = readCookie(headers.get("cookie"), VISITOR_COOKIE);
  return vid && VID.test(vid) ? `v:${keyedHash("vid", vid)}` : null;
}

export function visitorOf(request: Request): Visitor {
  let vid = readCookie(request.headers.get("cookie"), VISITOR_COOKIE);
  let setCookie: string | null = null;
  if (!vid || !VID.test(vid)) {
    vid = randomBytes(16).toString("base64url");
    setCookie = serializeCookie(VISITOR_COOKIE, vid, { maxAge: VISITOR_MAX_AGE });
  }
  return { key: `v:${keyedHash("vid", vid)}`, ipHash: ipHash(request.headers), setCookie };
}

/** Cookie-authenticated writes must come from our own pages (CSRF guard). */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(getConfig().PUBLIC_BASE_URL).origin;
}
