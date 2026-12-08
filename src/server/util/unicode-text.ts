/**
 * Characters some sinks cannot take.
 * - PostgreSQL: text / jsonb reject U+0000, jsonb rejects lone surrogates (U+D800–U+DFFF without a pair).
 *   Both become U+FFFD so lengths and positions stay the same (contract niceideas-share.md §6).
 * - HTML / XML text: C0 controls other than tab / newline / carriage return, and DEL, are not allowed.
 */
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Text PostgreSQL can store: U+0000 and lone surrogates → U+FFFD. */
export function storableText(value: string): string {
  return value.replace(UNSTORABLE, "\uFFFD");
}

/** Every string (values and object keys) of a JSON value made storable; other values are kept. */
export function storableJson(value: unknown): unknown {
  if (typeof value === "string") return storableText(value);
  if (Array.isArray(value)) return value.map(storableJson);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [storableText(k), storableJson(v)]));
  }
  return value;
}

/**
 * Whether JSON source text can decode to a string storableText would change: such strings only
 * come from `\u0000` / `\uD800`–`\uDFFF` escapes (raw NUL is invalid JSON; bad UTF-8 decodes to U+FFFD).
 */
export function mayHoldUnstorable(jsonText: string): boolean {
  return /\\u(0000|[dD][89a-fA-F])/.test(jsonText);
}

/** Text without the control characters HTML / XML text cannot hold (tab, newline and CR are kept). */
export function stripControls(value: string): string {
  return value.replace(CONTROLS, "");
}
