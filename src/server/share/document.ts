import { directionOf } from "@/i18n/locales";
import { escapeHtml } from "@/server/render/escape";
import { ZOOM_LINK_MARKER } from "@/server/render/media-html";
import { APP_VERSION } from "@/server/version";
import { siteHeader, type ChromeContext } from "./chrome";
import { CONSENT_SCRIPT, CONSENT_STYLE, pageConsent } from "./consent";
import { EMBED_SCRIPT, EMBED_STYLE, embedParentOrigin } from "./embed";
import { searchBox } from "./search-box";
import { siteAside, siteRail } from "./site-columns";
import { siteFooter } from "./site-footer";
import { phoneTabBar } from "./tab-bar";
import { themeHead } from "./theme";

export type PageDocument = {
  title: string;
  /** Extra <head> markup (already escaped). */
  head?: string;
  /** <main> markup (already escaped). */
  main: string;
  /** Feed pages: wide screens use the three-column shell (rail, feed, aside). */
  side?: boolean;
  /** Extra right-column panels under the search box (already escaped). */
  aside?: string;
  /** Current search query (prefills the right-column search box). */
  query?: string;
  /** Replacement header / footer (already escaped); default: site header and footer. */
  header?: string;
  footer?: string;
  /** Extra same-origin stylesheets (paths under /styles). */
  stylesheets?: string[];
  /** Extra same-origin deferred scripts (paths under /scripts). */
  scripts?: string[];
  /** Phone bottom tab bar; default: on for feed pages (`side`). The post page has its own action bar. */
  tabBar?: boolean;
  /** Usage analytics (after consent) when configured; default: on. Off for the settings page. */
  analytics?: boolean;
};

/** Same-origin asset URL with the release as cache buster. */
export const asset = (path: string) => `${path}?v=${APP_VERSION}`;

/** Pages showing images that open the viewer (post bodies, feed cards: `zoomLink`) load it. */
const hasZoomableImages = (main: string) => main.includes(ZOOM_LINK_MARKER);

/**
 * `<body>` attributes of an embedded page (embed.ts). In the iframe also what embed.js tells the embedding page:
 * whom, which post, what is shown.
 */
function embedAttrs(ctx: ChromeContext): string {
  const { embed } = ctx;
  if (!embed) return "";
  const parent = embed.frame ? embedParentOrigin() : null;
  const tell = parent ? ` data-embed-parent="${escapeHtml(parent)}" data-embed-slug="${escapeHtml(embed.slug)}" data-embed-state="${embed.state}"` : "";
  return ` class="ni-embed"${tell}`;
}

/** Full HTML document of a server-rendered page: no framework JS, readable without JS. */
export function renderPage(ctx: ChromeContext, page: PageDocument): string {
  const { locale, t } = ctx.intl;
  const viewer = hasZoomableImages(page.main);
  // Labels the enhancement scripts need (they carry no text of their own).
  const label = (name: string, key: string, values?: Record<string, string>) => `data-${name}-label="${escapeHtml(t(key, values))}"`;
  const data = [
    label("close", "share.action.close"),
    label("copied", "share.action.copied"),
    // `{name}` stays a placeholder for the script to fill in.
    label("reply-to", "share.comments.replyingTo", { name: "{name}" }),
    label("comment-error", "share.comments.error"),
    label("rate-limited", "share.comments.rateLimited"),
    label("report-done", "share.report.done"),
    ...(viewer
      ? [label("viewer", "share.viewer.label"), label("zoom", "share.viewer.zoom"), label("prev", "share.viewer.previous"), label("next", "share.viewer.next"), label("image-error", "share.viewer.error")]
      : []),
  ].join(" ");
  const { embed } = ctx;
  const consent = embed ? null : pageConsent(ctx, page.analytics ?? true);
  const stylesheets = [...(page.stylesheets ?? []), ...(viewer ? ["/styles/photoswipe.css", "/styles/viewer.css"] : []), ...(consent ? [CONSENT_STYLE] : []), ...(embed ? [EMBED_STYLE] : [])];
  const scripts = [...(page.scripts ?? []), ...(viewer ? ["/scripts/viewer.js"] : []), ...(consent ? [CONSENT_SCRIPT] : []), ...(embed?.frame ? [EMBED_SCRIPT] : [])];
  const main = page.side ? `<div class="ni-shell">${siteRail(ctx)}${page.main}${siteAside(ctx, searchBox(ctx, page.query) + (page.aside ?? ""))}</div>` : page.main;
  const body = embed
    ? main
    : `${page.header ?? siteHeader(ctx)}${main}${page.footer ?? siteFooter(ctx, page.side)}${(page.tabBar ?? !!page.side) ? phoneTabBar(ctx) : ""}${consent?.banner ?? ""}`;
  return (
    `<!doctype html><html lang="${locale}" dir="${directionOf(locale)}"><head><meta charset="utf-8">` +
    `${embed?.frame ? '<base target="_blank">' : ""}<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(page.title)}</title>` +
    `<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">` +
    `<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">` +
    `<link rel="stylesheet" href="${asset("/styles/fonts.css")}"><link rel="stylesheet" href="${asset("/styles/tokens.css")}">` +
    `<link rel="stylesheet" href="${asset("/styles/post-body.css")}"><link rel="stylesheet" href="${asset("/styles/share-page.css")}"><link rel="stylesheet" href="${asset("/styles/interact.css")}"><link rel="stylesheet" href="${asset("/styles/feed.css")}"><link rel="stylesheet" href="${asset("/styles/repost.css")}"><link rel="stylesheet" href="${asset("/styles/account.css")}"><link rel="stylesheet" href="${asset("/styles/search.css")}"><link rel="stylesheet" href="${asset("/styles/nav.css")}">${ctx.viewer ? `<link rel="stylesheet" href="${asset("/styles/compose.css")}"><link rel="stylesheet" href="${asset("/styles/settings.css")}"><link rel="stylesheet" href="${asset("/styles/notifications.css")}">` : ""}${page.side ? `<link rel="stylesheet" href="${asset("/styles/shell.css")}"><link rel="stylesheet" href="${asset("/styles/aside.css")}">` : ""}` +
    `${stylesheets.map((s) => `<link rel="stylesheet" href="${asset(s)}">`).join("")}${themeHead(ctx.theme, asset("/styles/dark.css"))}${page.head ?? ""}<script src="${asset("/scripts/share.js")}" defer></script><script src="${asset("/scripts/interact.js")}" defer></script>${scripts.map((s) => `<script src="${asset(s)}" defer></script>`).join("")}</head>` +
    `<body ${data}${consent?.bodyAttrs ?? ""}${embedAttrs(ctx)}>${body}</body></html>`
  );
}
