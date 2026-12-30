import { createHash, randomBytes } from "node:crypto";

/**
 * One-time tickets handed out for NiceNote (contract niceideas-share.md §10.2, §11.2): 256 random bits (base64url,
 * 43 characters), valid 60 seconds, used once. Only the SHA-256 is stored; the ticket itself is never logged.
 * Sign-in tickets (app-ticket/ticket.ts) and view tickets (share/view-ticket.ts) have separate tables: one never works as the other.
 */
export const TICKET_TTL_SECONDS = 60;
const TICKET = /^[A-Za-z0-9_-]{43}$/;

export const newTicket = () => randomBytes(32).toString("base64url");
export const ticketHash = (ticket: string) => createHash("sha256").update(ticket).digest("base64url");
/** False: cannot be a ticket, no need to ask the database. */
export const isTicketShaped = (ticket: string | null | undefined): ticket is string => !!ticket && TICKET.test(ticket);
