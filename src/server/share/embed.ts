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
 *   NiceIdeas in a new tab, so a page that can be framed has nothing to trick a visitor into clicking.
 */
export const EMBED_STYLE = "/styles/embed.css";
export const EMBED_SCRIPT = "/scripts/embed.js";
export const FRAME_PARAM = "frame";

/** What the page shows; told to the embedding page (public/scripts/embed.js), which cannot see it otherwise. */
export type EmbedState = "ok" | "preparing" | "locked" | "not_found" | "gone";

export type EmbedContext = {
  /** In NiceNote web's iframe: read-only, no cookies. */
  frame: boolean;
  slug: string;
  state: EmbedState;
};

/** The one origin allowed to frame `?frame=1` pages; null when not configured (then nobody can). */
export function embedParentOrigin(): string | null {
  const url = getConfig().EMBED_PARENT_ORIGIN;
  return url ? new URL(url).origin : null;
}

const isFrame = (url: URL) => url.searchParams.get(FRAME_PARAM) === "1";

/** `?frame=1` pages never look at cookies: the same page whether or not the browser sends them. */
export function embedRequest(request: Request): Request {
  if (!isFrame(new URL(request.url))) return request;
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  return new Request(request.url, { headers });
}

/**
 * Page context of an embedded page. The theme comes from the address alone (default: follow the system), without
 * the theme cookie or a redirect. `path` is where links come back to: in an app the embedded page itself, with its
 * theme and language; from the iframe the post on NiceIdeas.
 */
export function embedContext(page: ChromeContext, request: Request, slug: string): ChromeContext {
  const url = new URL(request.url);
  const frame = isFrame(url);
  const param = url.searchParams.get(THEME_PARAM);
  const theme: Theme = isTheme(param) ? param : "auto";
  const post = `/p/${encodeURIComponent(slug)}`;
  const keep = new URLSearchParams();
  if (isTheme(param)) keep.set(THEME_PARAM, param);
  if (url.searchParams.get(LANG_PARAM) === page.intl.locale) keep.set(LANG_PARAM, page.intl.locale);
  const query = keep.size ? `?${keep}` : "";
  return { ...page, theme, path: frame ? post : `${post}/embed${query}`, embed: { frame, slug, state: "ok" } };
}

/** The context with the state the page is about to show (unchanged on normal pages). */
export const withEmbedState = (ctx: ChromeContext, state: EmbedState): ChromeContext =>
  ctx.embed ? { ...ctx, embed: { ...ctx.embed, state } } : ctx;
