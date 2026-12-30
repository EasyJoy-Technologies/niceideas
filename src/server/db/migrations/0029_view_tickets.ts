import { sql, type Kysely } from "kysely";

/**
 * One-time view tickets for NiceNote web's iframe (contract niceideas-share.md §11, plan
 * docs/plan/2026-12-30-share-embed.md §6): one post, for its author, read-only. Only the SHA-256 is stored; valid 60 s.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE view_ticket (
      id_hash    text PRIMARY KEY,
      post_id    uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
      user_id    text NOT NULL REFERENCES profile (user_id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      used_at    timestamptz
    );
    CREATE INDEX view_ticket_expires_idx ON view_ticket (expires_at);
    CREATE INDEX view_ticket_post_idx ON view_ticket (post_id);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE IF EXISTS view_ticket;`.execute(db);
}
