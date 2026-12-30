import { embedContext, embedRequest } from "@/server/share/embed";
import { postView } from "@/server/share/post-view";
import { pageContext } from "@/server/share/respond";

/** Embedded post page for NiceNote's "My shares" (src/server/share/embed.ts; docs/api/nicenote.md). */
export async function GET(incoming: Request, ctx: RouteContext<"/p/[slug]/embed">) {
  const request = embedRequest(incoming);
  const slug = (await ctx.params).slug;
  return postView(request, embedContext(await pageContext(request), request, slug), slug);
}
