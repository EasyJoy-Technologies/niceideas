import { DatabaseError } from "pg";

/** PostgreSQL refused text it cannot store (U+0000, a lone surrogate, bytes outside the encoding). */
export function isUnstorableTextError(err: unknown): boolean {
  return err instanceof DatabaseError && (err.code === "22P05" || err.code === "22021");
}
