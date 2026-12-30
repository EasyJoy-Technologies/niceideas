import { sessionProfile } from "@/server/auth/web/session";
import { webAuthSettings } from "@/server/auth/web/settings";
import { analyticsCspSources } from "@/server/analytics/analytics";
import { getConfig } from "@/server/config/env";
import { getDb } from "@/server/db";
import type { Db } from "@/server/db/client";
import type { Profile } from "@/server/db/schema";
import { listNotifications } from "@/server/db/repos/notifications";
import { ensureSourceRegistry } from "./source-registry";
import { countryFromHeaders, decideAccess, logRegionDecision, type AccessClass } from "@/server/region/region-policy";
import type { ChromeContext } from "./chrome";
import { embedParentOrigin, type EmbedContext } from "./embed";
import { pageIntl, requestLocale } from "./locale";
import { requestTheme } from "./theme";

function signInOrigin(): string {
  const s = webAuthSettings();
  return s ? ` ${new URL(s.issuer).origin}` : "";
}

/**
 * Server-rendered pages carry no inline script or style: everything is same-origin,
 * except media (public bucket domain), avatars (any https host) and, when configured, the
 * analytics vendors (src/server/analytics; their scripts load only after consent).
 * Embedded post pages have no analytics; only `?frame=1` ones can be framed, by NiceNote web.
 */
function contentSecurityPolicy(embed?: EmbedContext): string {
  const analytics = (directive: Parameters<typeof analyticsCspSources>[0]) => (embed ? "" : analyticsCspSources(directive));
  const media = new URL(getConfig().MEDIA_PUBLIC_BASE_URL).origin;
  return [
    "default-src 'self'",
    `img-src 'self' ${media} https: data:`,
    `media-src 'self' ${media}`,
    `script-src 'self'${analytics("script-src")}`,
    "style-src 'self'",
    "font-src 'self'",
    `connect-src 'self'${analytics("connect-src")}`,
    "object-src 'none'",
    "base-uri 'none'",
    // Sign-out posts here and is redirected to the NiceMatrix sign-out page.
    `form-action 'self'${signInOrigin()}`,
    `frame-ancestors ${(embed?.frame && embedParentOrigin()) || "'none'"}`,
  ].join("; ");
}

/** Badge count (capped; shown as "99+"). */
async function unreadNotifications(db: Db, viewer: Profile): Promise<number> {
  return (await listNotifications(db, viewer.user_id, viewer.notifications_seen_at, 100)).length;
}

/**
 * Page context of a server-rendered page. Blocking of `site` pages in mainland China
 * happens in `src/proxy.ts`; here the decision only selects the restricted chrome.
 * The signed-in viewer is known wherever the page is allowed: in mainland China that is the post
 * pages, where a session (from an app's sign-in ticket, contract niceideas-share.md §10) shows
 * the author's own private posts; the restricted chrome still shows no account controls.
 */
export async function pageContext(request: Request, access: AccessClass = "share"): Promise<ChromeContext> {
  const path = new URL(request.url).pathname;
  const decision = decideAccess({ country: countryFromHeaders(request.headers), access, mode: getConfig().REGION_POLICY_CN });
  logRegionDecision(path, access, decision);
  await ensureSourceRegistry(getDb()).catch(() => undefined);
  const viewer = decision.allowed ? await sessionProfile(getDb(), request.headers).catch(() => null) : null;
  // The notification badge is not shown in the restricted chrome.
  const unread = viewer && !decision.restricted ? await unreadNotifications(getDb(), viewer).catch(() => 0) : 0;
  return { intl: await pageIntl(requestLocale(request)), restricted: decision.restricted, path, viewer, unread, theme: requestTheme(request) };
}

/** HTML response; output varies by language and region, so shared caches must not store it. */
export function htmlResponse(html: string, status: number, embed?: EmbedContext): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": embed?.ticket ? "no-store" : "private, no-cache",
      Vary: "Accept-Language, Cookie, CF-IPCountry",
      "Content-Security-Policy": contentSecurityPolicy(embed),
      "X-Content-Type-Options": "nosniff",
      // Embedded pages: addresses stay between us and the app.
      "Referrer-Policy": embed ? "same-origin" : "strict-origin-when-cross-origin",
      ...(embed ? { "X-Robots-Tag": "noindex" } : {}),
    },
  });
}
