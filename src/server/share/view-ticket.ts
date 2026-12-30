import { isTicketShaped, newTicket, TICKET_TTL_SECONDS, ticketHash } from "@/server/auth/one-time-ticket";
import type { Db } from "@/server/db/client";
import { findPostBySlug } from "@/server/db/repos/posts";
import { consumeViewTicket, insertViewTicket } from "@/server/db/repos/view-tickets";
import { readForm } from "@/server/http/read-form";

/**
 * One-time view tickets (contract niceideas-share.md §11): NiceNote web's iframe has no NiceIdeas session, so a
 * ticket opens one post there for its author, read-only. It never starts a session.
 */
const MAX_FORM_BYTES = 1024;

/** A new ticket for the post's author; the caller has checked both. */
export async function issueViewTicket(db: Db, postId: string, userId: string): Promise<{ ticket: string; expiresAt: Date }> {
  const ticket = newTicket();
  const expiresAt = await insertViewTicket(db, { idHash: ticketHash(ticket), postId, userId, ttlSeconds: TICKET_TTL_SECONDS });
  return { ticket, expiresAt };
}

/**
 * The user whose ticket the form carries, when it is good for the post at `slug`; else null. Used up either way.
 * Logged: the outcome category, never the ticket, user or post.
 */
export async function redeemViewTicket(db: Db, request: Request, slug: string): Promise<string | null> {
  const ticket = (await readForm(request, MAX_FORM_BYTES))?.get("ticket");
  const use = isTicketShaped(ticket) ? await consumeViewTicket(db, ticketHash(ticket)) : ({ state: "unknown" } as const);
  const matches = use.state === "ok" && (await findPostBySlug(db, slug))?.id === use.postId;
  console.info(JSON.stringify({ event: "view_ticket", action: "view", result: use.state === "ok" && !matches ? "other_post" : use.state }));
  return use.state === "ok" && matches ? use.userId : null;
}
