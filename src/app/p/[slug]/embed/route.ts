import { getDb } from "@/server/db";
import { embedContext, embedRequest } from "@/server/share/embed";
import { postView } from "@/server/share/post-view";
import { pageContext } from "@/server/share/respond";
import { redeemViewTicket } from "@/server/share/view-ticket";

type Ctx = RouteContext<"/p/[slug]/embed">;

/** Embedded post page for NiceNote's "My shares" (src/server/share/embed.ts; docs/api/nicenote.md). */
export async function GET(incoming: Request, ctx: Ctx) {
  const request = embedRequest(incoming);
  const slug = (await ctx.params).slug;
  return postView(request, embedContext(await pageContext(request), request, slug), slug);
}

/** The same page in NiceNote web's iframe, opened with the author's one-time view ticket (contract niceideas-share.md §11.3). */
export async function POST(incoming: Request, ctx: Ctx) {
  const slug = (await ctx.params).slug;
  const ticket = { userId: await redeemViewTicket(getDb(), incoming, slug) };
  const request = embedRequest(incoming);
  return postView(request, embedContext(await pageContext(request), request, slug, ticket), slug);
}
