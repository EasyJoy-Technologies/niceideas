import { getConfig } from "@/server/config/env";
import { isTicketShaped, newTicket, TICKET_TTL_SECONDS, ticketHash } from "@/server/auth/one-time-ticket";
import type { Db } from "@/server/db/client";
import { insertWebTicket, consumeWebTicket, type TicketUse } from "@/server/db/repos/web-tickets";

/** One-time sign-in tickets for app WebViews (contract niceideas-share.md §10.2; one-time-ticket.ts), bound to one user. */
export const APP_TICKET_PATH = "/auth/app-ticket";

/** Where the app redeems a ticket (this deployment's site). */
export const appTicketExchangeUrl = () => `${getConfig().PUBLIC_BASE_URL.replace(/\/$/, "")}${APP_TICKET_PATH}`;

/** Issues a ticket for an existing profile; call after the account was found active. */
export async function issueTicket(db: Db, userId: string): Promise<{ ticket: string; expiresAt: Date }> {
  const ticket = newTicket();
  const expiresAt = await insertWebTicket(db, { idHash: ticketHash(ticket), userId, ttlSeconds: TICKET_TTL_SECONDS });
  return { ticket, expiresAt };
}

/** Redeems a ticket (malformed → `unknown` without a database call). */
export async function redeemTicket(db: Db, ticket: string | null): Promise<TicketUse> {
  return isTicketShaped(ticket) ? consumeWebTicket(db, ticketHash(ticket)) : { state: "unknown" };
}
