import { randomUUID } from "node:crypto";
import { getDb } from "@/server/db";
import { followingAmong } from "@/server/db/repos/follows";
import { postPageVersion } from "@/server/db/repos/posts";
import { peekVisitorKey } from "@/server/interactions/visitor";
import { safeError } from "@/server/util/safe-error";
import type { ChromeContext } from "./chrome";
import { withEmbedState } from "./embed";
import { commentPage, loadPageInteractions } from "./load-interactions";
import { loadSharePost } from "./load-post";
import { loadPostAside } from "./load-post-aside";
import { loadQuoted } from "./load-quotes";
import { renderLockedPage } from "./locked-page";
import { cachedPage, type RenderedPage } from "./page-cache";
import { pageNotice, renderPostPage, renderPreparingPage } from "./post-page";
import { renderStatusPage } from "./status-page";

async function render(request: Request, page: ChromeContext, slug: string): Promise<RenderedPage> {
  const db = getDb();
  const url = new URL(request.url);
  const viewerId = page.viewer?.user_id ?? null;
  const follows = async (authorId: string) => (viewerId ? (await followingAmong(db, viewerId, [authorId])).has(authorId) : false);
  // Private posts: their author only; everyone else gets the page of a nonexistent post. Followers-only /
  // friends-only posts: the lock page for viewers outside their audience. A view ticket counts for reading only.
  const result = await loadSharePost(db, slug, viewerId ?? page.embed?.ticket?.userId ?? null);
  if (result.state === "not_found") return { html: renderStatusPage(withEmbedState(page, "not_found"), "notFound"), status: 404 };
  if (result.state === "gone") return { html: renderStatusPage(withEmbedState(page, "gone"), result.reason), status: 410 };
  if (result.state === "preparing") return { html: renderPreparingPage(withEmbedState(page, "preparing"), result.post, result.author), status: 200 };
  if (result.state === "locked") {
    return { html: renderLockedPage(withEmbedState(page, "locked"), result.author, result.audience, await follows(result.author.user_id)), status: 403 };
  }
  const { post, author } = result.data;
  const social = await loadPageInteractions(db, post, viewerId, peekVisitorKey(request.headers), commentPage(url));
  const following = await follows(author.user_id);
  const aside = page.restricted || page.embed ? null : { ...(await loadPostAside(db, author, post.id)), following };
  const quoted = post.quote_of ? (await loadQuoted(db, [post.quote_of])).get(post.quote_of) ?? null : undefined;
  return { html: renderPostPage(page, result.data, social, aside, following, pageNotice(url), quoted), status: 200 };
}

/** The post at `slug` as a full or embedded page (`page.embed`): 200 / 403 / 404 / 410, briefly cached for anonymous visitors. */
export async function postView(request: Request, page: ChromeContext, slug: string): Promise<Response> {
  try {
    return await cachedPage(request, page, () => render(request, page, slug), await postPageVersion(getDb(), slug));
  } catch (err) {
    console.error(`[share] page failed errorId=${randomUUID()}`, safeError(err));
    throw err;
  }
}
