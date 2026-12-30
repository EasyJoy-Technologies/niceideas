import { jsonOk } from "@/server/http/json";
import { parseBody, viewTicketBody } from "@/server/nicenote/requests";
import { sourceRoute } from "@/server/nicenote/source-route";
import { createViewTicket } from "@/server/nicenote/view-ticket";

/** NiceMatrix backend: one-time ticket showing the author's post in NiceNote web's iframe (contract §11.2). Never logs the ticket. */
export const POST = sourceRoute<RouteContext<"/api/internal/v1/nicenote/posts/[id]/view-tickets">>("nicenote.view_ticket", async ({ db, json }, ctx) => {
  const { ticket, expiresAt, embedUrl } = await createViewTicket(db, (await ctx.params).id, parseBody(viewTicketBody, json));
  console.info(JSON.stringify({ event: "view_ticket", action: "issue" }));
  return jsonOk({ ticket, expiresAt: expiresAt.toISOString(), embedUrl }, 201);
});
