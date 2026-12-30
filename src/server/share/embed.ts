import { getConfig } from "@/server/config/env";
import type { ChromeContext } from "./chrome";
import { LANG_PARAM } from "./locale";
import { isTheme, type Theme } from "./theme";
import { THEME_PARAM } from "./theme-param";

/**
 * Embedded post page `/p/{slug}/embed` for NiceNote's "My shares" (plan docs/plan/2026-12-30-share-embed.md):
 * the post and its comments without the site around them. Two uses, one layout:
 * - app WebView (no `frame`): has the NiceIdeas session, works like the normal page, never framable;
 * - NiceNote web (`?frame=1`): framable by NiceNote web only, and read-only: every action is a link that opens
 *   NiceIdeas in a new tab, so a page that can be framed has nothing to trick a visitor into clicking. Posts that are
 *   not open to everyone are opened there with a one-time ticket in a POST (view-ticket.ts).
 */
export const EMBED_STYLE = "/styles/embed.css";
export const EMBED_SCRIPT = "/scripts/embed.js";
export const FRAME_PARAM = "frame";
/** Added to a post's URL: the page for the iframe. */
export const embedFramePath = `/embed?${FRAME_PARAM}=1`;

/**
 * What the page shows; told to the embedding page (public/scripts/embed.js), which cannot see it otherwise.
 * `ticket_invalid`: opened with an expired, used or wrong ticket, and the post is not shown without one.
 */
export type EmbedState = "ok" | "preparing" | "locked" | "not_found" | "gone" | "ticket_invalid";

export type EmbedContext = {
  /** In NiceNote web's iframe: read-only, no cookies. */
  frame: boolean;
  slug: string;
  state: EmbedState;
  /** Opened with a view ticket: whose, null when it was not good. Never a signed-in viewer: only reading is allowed. */
  ticket?: { userId: string | null };
};

/** The one origin allowed to frame `?frame=1` pages; null when not configured (then nobody can). */
export function embedParentOrigin(): string | null {
  const url = getConfig().EMBED_PARENT_ORIGIN;
  return url ? new URL(url).origin : null;
}

/** Ticket pages (POST) are always the read-only one. */
const isFrame = (request: Request) => request.method === "POST" || new URL(request.url).searchParams.get(FRAME_PARAM) === "1";

/** Iframe pages never look at cookies: the same page whether or not the browser sends them. */
export function embedRequest(request: Request): Request {
  if (!isFrame(request)) return request;
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  return new Request(request.url, { method: request.method, headers });
}

/**
 * Page context of an embedded page. The theme comes from the address alone (default: follow the system), without
 * the theme cookie or a redirect. `path` is where links come back to: in an app the embedded page itself, with its
 * theme and language; from the iframe the post on NiceIdeas.
 */
export function embedContext(page: ChromeContext, request: Request, slug: string, ticket?: EmbedContext["ticket"]): ChromeContext {
  const url = new URL(request.url);
  const frame = isFrame(request);
  const param = url.searchParams.get(THEME_PARAM);
  const theme: Theme = isTheme(param) ? param : "auto";
  const post = `/p/${encodeURIComponent(slug)}`;
  const keep = new URLSearchParams();
  if (isTheme(param)) keep.set(THEME_PARAM, param);
  if (url.searchParams.get(LANG_PARAM) === page.intl.locale) keep.set(LANG_PARAM, page.intl.locale);
  const query = keep.size ? `?${keep}` : "";
  return { ...page, theme, path: frame ? post : `${post}/embed${query}`, embed: { frame, slug, state: "ok", ticket } };
}

/** The context with the state the page is about to show (unchanged on normal pages). */
export function withEmbedState(ctx: ChromeContext, state: EmbedState): ChromeContext {
  if (!ctx.embed) return ctx;
  // A bad ticket is told whether or not the post exists: nothing to learn from guessing.
  const refused = ctx.embed.ticket?.userId === null && (state === "not_found" || state === "locked");
  return { ...ctx, embed: { ...ctx.embed, state: refused ? "ticket_invalid" : state } };
}
