import type { Post } from "@/server/db/schema";
import { publicUrl } from "@/server/media/keys";
import { signMedia } from "./media-signature";
import { isOpenToAll } from "./visibility";

/** Turns an object key into the URL a page uses for it. */
export type MediaUrl = (key: string) => string;

/** Address of the media of a post that is not public, checked per viewer (src/app/p/[slug]/media/[...key]). */
export const ownMediaUrl = (slug: string, key: string) => `/p/${slug}/media/${key}`;

/**
 * Public posts link the public media domain; the others the checked route (their media are not public).
 * `signed`: the page is shown without a session (view ticket), so addresses that need one carry a signature.
 */
export function mediaUrlFor(post: Pick<Post, "slug" | "visibility">, signed = false): MediaUrl {
  if (post.visibility === "public") return publicUrl;
  const own: MediaUrl = (key) => ownMediaUrl(post.slug, key);
  return signed && !isOpenToAll(post.visibility) ? (key) => `${own(key)}?${signMedia(post.slug, key)}` : own;
}
