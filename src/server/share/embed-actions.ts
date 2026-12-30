import { escapeHtml } from "@/server/render/escape";
import { signInHref } from "./account-menu";
import type { ChromeContext } from "./chrome";
import { icon } from "./icons";

/**
 * Read-only stand-ins for the controls of a post page inside NiceNote web's iframe (embed.ts): links to the post on
 * NiceIdeas, signed in. They open a new tab (`<base target="_blank">`, document.ts). Mainland China has no sign-in
 * pages: straight to the post.
 */
export const openPostHref = (ctx: ChromeContext) => (ctx.restricted ? ctx.path : signInHref(ctx));

/** Like (post or comment) or reply: same look as the button, `inner` already escaped. */
export function openPostAction(ctx: ChromeContext, label: string, inner: string): string {
  return `<a class="ni-act" href="${escapeHtml(openPostHref(ctx))}" aria-label="${escapeHtml(label)}">${inner}</a>`;
}

/** In place of the comment form: looks like its field. */
export function openPostComposer(ctx: ChromeContext): string {
  return `<a class="ni-cmt-open" href="${escapeHtml(openPostHref(ctx))}"><span>${escapeHtml(ctx.intl.t("share.comments.placeholder"))}</span>${icon("outLink")}</a>`;
}
