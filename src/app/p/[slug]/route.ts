import { postView } from "@/server/share/post-view";
import { pageContext } from "@/server/share/respond";
import { themeParamRedirect } from "@/server/share/theme-param";

/** Public post page (plan §6, §16): plain server HTML. */
export async function GET(request: Request, ctx: RouteContext<"/p/[slug]">) {
  // Apps opening their user's own post pass `?theme=` (docs/api/nicenote.md).
  const themed = themeParamRedirect(request);
  if (themed) return themed;
  return postView(request, await pageContext(request), (await ctx.params).slug);
}
