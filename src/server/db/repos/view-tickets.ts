import { sql } from "kysely";
import type { Db } from "../client";

/** Stores a view ticket's hash valid for `ttlSeconds` (database clock); returns its expiry. */
export async function insertViewTicket(db: Db, row: { idHash: string; postId: string; userId: string; ttlSeconds: number }): Promise<Date> {
  const r = await db
    .insertInto("view_ticket")
    .values({ id_hash: row.idHash, post_id: row.postId, user_id: row.userId, expires_at: sql<Date>`now() + make_interval(secs => ${row.ttlSeconds})` })
    .returning("expires_at")
    .executeTakeFirstOrThrow();
  return r.expires_at;
}

export type ViewTicketUse = { state: "ok"; postId: string; userId: string } | { state: "expired" | "used" | "unknown" };

/** Uses a ticket up in one statement, so concurrent requests with the same one cannot both get it. */
export async function consumeViewTicket(db: Db, idHash: string): Promise<ViewTicketUse> {
  const row = await db
    .updateTable("view_ticket")
    .set({ used_at: sql<Date>`now()` })
    .where("id_hash", "=", idHash)
    .where("used_at", "is", null)
    .returning(["post_id", "user_id", sql<boolean>`expires_at > now()`.as("live")])
    .executeTakeFirst();
  if (row) return row.live ? { state: "ok", postId: row.post_id, userId: row.user_id } : { state: "expired" };
  // Diagnostics only: tell a second use from a ticket that never existed (or was purged).
  const known = await db.selectFrom("view_ticket").select("id_hash").where("id_hash", "=", idHash).executeTakeFirst();
  return { state: known ? "used" : "unknown" };
}

/** Daily maintenance: every expired ticket (used or not) goes. */
export async function purgeExpiredViewTickets(db: Db): Promise<number> {
  const r = await db.deleteFrom("view_ticket").where("expires_at", "<", sql<Date>`now()`).executeTakeFirst();
  return Number(r.numDeletedRows ?? 0);
}
