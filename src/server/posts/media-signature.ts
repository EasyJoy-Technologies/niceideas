import { timingSafeEqual } from "node:crypto";
import { keyedHash } from "@/server/util/keyed-hash";

/**
 * Signed addresses for the media of a post that is not open to everyone, on a page opened with a view ticket
 * (share/view-ticket.ts): NiceNote web's iframe has no session to check. One file of one post, for an hour; the
 * post must still be live and use the file (share/own-media-route.ts). One parameter, `sig=<expiry>.<hash>`: nothing
 * to escape in markup, and access logs drop it by its name.
 */
export const MEDIA_SIGNATURE_PARAM = "sig";
const TTL_SECONDS = 3600;

const hashOf = (slug: string, key: string, expires: number) => keyedHash("media-view", `${slug}:${key}:${expires}`);

export function signMedia(slug: string, key: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + TTL_SECONDS;
  return `${MEDIA_SIGNATURE_PARAM}=${expires}.${hashOf(slug, key, expires)}`;
}

export function isMediaSignatureValid(slug: string, key: string, signature: string | null, now = Date.now()): boolean {
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{32})$/.exec(signature ?? "");
  if (!m || Number(m[1]) * 1000 <= now) return false;
  return timingSafeEqual(Buffer.from(m[2]), Buffer.from(hashOf(slug, key, Number(m[1]))));
}
