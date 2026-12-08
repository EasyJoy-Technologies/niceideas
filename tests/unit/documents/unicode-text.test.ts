import { DatabaseError } from "pg";
import { describe, expect, it } from "vitest";
import { isUnstorableTextError } from "@/server/db/errors";
import { deriveSummary, deriveTitle } from "@/server/documents/derive";
import type { SourceDocument } from "@/server/documents/source-schema";
import { parseDocument } from "@/server/documents/validate";
import { parseJsonBytes } from "@/server/http/read-json";
import { escapeHtml } from "@/server/render/escape";
import { safeError } from "@/server/util/safe-error";
import { mayHoldUnstorable, storableJson, storableText, stripControls } from "@/server/util/unicode-text";

const bytes = (s: string) => new TextEncoder().encode(s);

describe("storableText", () => {
  it("replaces U+0000 and lone surrogates with U+FFFD, keeps pairs, length and other text", () => {
    expect(storableText("a\u0000b")).toBe("a\uFFFDb");
    expect(storableText("x\uD800y\uDC00z")).toBe("x\uFFFDy\uFFFDz");
    expect(storableText("end\uD83D")).toBe("end\uFFFD");
    expect(storableText("😀 ok\u0001\t\n")).toBe("😀 ok\u0001\t\n");
    const zipLike = "PK\u0003\u0004\u0014\u0000\u0000\u0000\uDBFF";
    expect(storableText(zipLike)).toHaveLength(zipLike.length);
  });

  it("walks JSON values and keys; other values stay", () => {
    expect(storableJson({ "k\u0000": ["\u0000", 1, null, true, { t: "\uDC00" }] })).toEqual({ "k\uFFFD": ["\uFFFD", 1, null, true, { t: "\uFFFD" }] });
  });

  it("detects the escapes that can decode to unstorable text", () => {
    expect(mayHoldUnstorable('{"t":"\\u0000"}')).toBe(true);
    expect(mayHoldUnstorable('{"t":"\\uD800"}')).toBe(true);
    expect(mayHoldUnstorable('{"t":"\\udfff"}')).toBe(true);
    expect(mayHoldUnstorable('{"t":"\\u0001 \\u00e9 \\ud7ff"}')).toBe(false);
  });
});

describe("parseJsonBytes", () => {
  it("returns storable strings for escaped NUL and lone surrogates", () => {
    expect(parseJsonBytes(bytes('{"text":"a\\u0000b\\ud800c\\ud83d\\ude00\\u0001"}'))).toEqual({ text: "a\uFFFDb\uFFFDc😀\u0001" });
  });
});

describe("HTML-facing text", () => {
  it("escapeHtml drops control characters HTML cannot hold, keeps tab / newline / CR", () => {
    expect(escapeHtml("a\u0001\u0008\u000B\u000C\u000E\u001F\u007F<b>\t\n\r")).toBe("a&lt;b&gt;\t\n\r");
    expect(stripControls("\u0000x\u0007")).toBe("x");
  });

  it("summary and title of a NiceNote document carry no control characters", () => {
    const doc: SourceDocument = { version: 1, origin: "nicenote", title: "T\u0002itle", blocks: [{ type: "text", text: "PK\u0003\u0004 body\u007F\uFFFD" }] };
    expect(deriveTitle(doc)).toBe("Title");
    expect(deriveSummary(doc)).toBe("PK body\uFFFD");
  });

  it("API documents: every string is storable, also captions and labels not cleaned otherwise", () => {
    const doc = parseDocument({ version: 1, title: "a\uD800", blocks: [{ type: "text", text: "x\u0000y" }, { type: "audio", mediaId: "22222222-2222-4222-8222-222222222222", title: "t\u0000", markers: [{ timeMs: 0, label: "\uDC00" }] }] });
    expect(JSON.stringify(doc)).not.toMatch(/\\u0000|\\ud[89a-f]/i);
    expect(doc.title).toBe("a\uFFFD");
  });
});

describe("database errors", () => {
  const pgError = (code: string) => Object.assign(new DatabaseError("unsupported Unicode escape sequence", 0, "error"), { code, detail: "\\u0000 cannot be converted to text.", where: 'JSON data, line 1: {"type":"text","text":"PK...', routine: "json_errsave_error" });

  it("logs code / detail / routine, never `where` or the statement", () => {
    const logged = safeError(pgError("22P05"));
    expect(logged).toEqual({ code: "22P05", message: "unsupported Unicode escape sequence", detail: "\\u0000 cannot be converted to text.", routine: "json_errsave_error" });
    expect(JSON.stringify(logged)).not.toContain("PK");
    expect(safeError(Object.assign(pgError("23505"), { detail: "Key (slug)=(secret) already exists." }))).not.toHaveProperty("detail");
  });

  it("recognizes text PostgreSQL cannot store", () => {
    expect(isUnstorableTextError(pgError("22P05"))).toBe(true);
    expect(isUnstorableTextError(pgError("22021"))).toBe(true);
    expect(isUnstorableTextError(pgError("23505"))).toBe(false);
    expect(isUnstorableTextError(new Error("22P05"))).toBe(false);
  });
});
