import { DatabaseError } from "pg";

/**
 * Log-safe view of a failure. PostgreSQL errors keep their code, detail and schema names only:
 * `where` / `internalQuery` quote the statement and its parameters (user content), never logged.
 * Integrity errors (class 23) also drop `detail`, which repeats the offending key values.
 */
export function safeError(err: unknown): Record<string, unknown> | string {
  if (err instanceof DatabaseError) {
    const keep = { code: err.code, message: err.message, detail: err.code?.startsWith("23") ? undefined : err.detail, constraint: err.constraint, table: err.table, column: err.column, routine: err.routine };
    return Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined));
  }
  if (err instanceof Error) return { name: err.name, message: err.message, stack: err.stack };
  return String(err);
}
