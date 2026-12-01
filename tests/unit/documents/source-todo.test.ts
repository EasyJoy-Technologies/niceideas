import { describe, expect, it } from "vitest";
import { sourceDocumentSchema } from "@/server/documents/source-schema";
import { parseStoredDocument } from "@/server/documents/stored";
import { renderDocumentHtml } from "@/server/render/document-html";

const url = (key: string) => `https://media.test/${key}`;
const doc = (blocks: unknown[]) => ({ version: 1, blocks });
const item = (text: string, extra: Record<string, unknown> = {}) => ({ checked: false, runs: [{ text }], ...extra });
const render = (blocks: unknown[], locale?: string) =>
  renderDocumentHtml(parseStoredDocument({ ...sourceDocumentSchema.parse(doc(blocks)), origin: "nicenote" }), new Map(), url, { locale });

describe("NiceNote to-do numbers and completion times (niceideas-share.md §6)", () => {
  it("schema accepts documents with and without number / checkedAt and keeps the fields for storage", () => {
    const old = sourceDocumentSchema.parse(doc([{ type: "todo", items: [item("a"), { checked: true, runs: [{ text: "b" }] }] }]));
    expect(old.blocks[0]).toEqual({ type: "todo", items: [{ checked: false, runs: [{ text: "a" }] }, { checked: true, runs: [{ text: "b" }] }] });
    const parsed = sourceDocumentSchema.parse(doc([{ type: "todo", items: [item("a", { number: 1 }), item("b", { checked: true, number: 2, checkedAt: "2026-12-01T04:08:00.000Z" })] }]));
    const stored = parseStoredDocument(JSON.parse(JSON.stringify({ ...parsed, origin: "nicenote" })));
    expect(stored.blocks[0]).toEqual({ type: "todo", items: [{ checked: false, runs: [{ text: "a" }], number: 1 }, { checked: true, runs: [{ text: "b" }], number: 2, checkedAt: "2026-12-01T04:08:00.000Z" }] });
  });

  it("schema refuses invalid numbers and times", () => {
    for (const bad of [{ number: 0 }, { number: 1.5 }, { number: -1 }, { checkedAt: "yesterday" }, { checkedAt: "2026-12-01" }]) {
      expect(sourceDocumentSchema.safeParse(doc([{ type: "todo", items: [item("a", bad)] }])).success).toBe(false);
    }
  });

  it("renders checkbox → number → body; one column width for the whole note", () => {
    const items = Array.from({ length: 12 }, (_, i) => item(`t${i + 1}`, { number: i + 1 }));
    const html = render([
      { type: "todo", items: items.slice(0, 4) },
      { type: "rich", lines: [{ kind: "paragraph", runs: [{ text: "between" }] }] },
      { type: "todo", items: items.slice(4) },
    ]);
    // Both lists use the width of "12." (2 digits), also the first one that only goes up to 4.
    expect(html.match(/<ul class="ni-todo ni-todo-numbered ni-todo-n2">/g)).toHaveLength(2);
    expect(html).toContain('<li class="ni-todo-item"><label><input type="checkbox" disabled><span class="ni-todo-body"><span class="ni-todo-line"><span class="ni-todo-num">1.</span><span class="ni-todo-text">t1</span></span></span></label></li>');
    expect(html).toContain('<span class="ni-todo-num">12.</span>');
  });

  it("an unnumbered item in a numbered note keeps the column (bodies line up)", () => {
    const html = render([{ type: "todo", items: [item("a", { number: 1 }), item("b")] }]);
    expect(html).toContain('<span class="ni-todo-body"><span class="ni-todo-line"><span class="ni-todo-num"></span><span class="ni-todo-text">b</span></span>');
  });

  it("completed items with checkedAt get a time line under the body (UTC fallback in the page language)", () => {
    const at = "2026-12-01T04:08:00.000Z";
    const done = [{ type: "todo", items: [item("x", { checked: true, number: 6, checkedAt: at })] }];
    expect(render(done, "zh-Hans")).toContain(
      `<li class="ni-todo-item ni-done"><label><input type="checkbox" disabled checked><span class="ni-todo-body"><span class="ni-todo-line"><span class="ni-todo-num">6.</span><span class="ni-todo-text">x</span></span><span class="ni-todo-at"><span>✓ <time datetime="${at}" data-clock>2026年12月1日 04:08</time></span></span></span></label></li>`,
    );
    expect(render(done, "en")).toContain(">Dec 1, 2026, 04:08</time>");
    // Offsets are accepted and written as UTC.
    expect(render([{ type: "todo", items: [item("x", { checked: true, checkedAt: "2026-11-30T21:08:00-07:00" })] }], "en")).toContain(`datetime="${at}"`);
    // In a 2-digit note the line of "6." starts 1ch in (under the "6", not under the column start).
    const wide = render([{ type: "todo", items: [item("x", { checked: true, number: 6, checkedAt: at }), item("y", { checked: true, number: 10, checkedAt: at })] }], "en");
    expect(wide).toContain('<span class="ni-todo-num">6.</span><span class="ni-todo-text">x</span></span><span class="ni-todo-at ni-todo-in1">');
    expect(wide).toContain('<span class="ni-todo-num">10.</span><span class="ni-todo-text">y</span></span><span class="ni-todo-at">');
    // Not completed: no time line, even if a time came along.
    expect(render([{ type: "todo", items: [item("y", { checkedAt: at })] }])).not.toContain("ni-todo-at");
  });

  it("old documents without number / checkedAt render as before (no number column, no time)", () => {
    const html = render([{ type: "todo", items: [item("a<b", { checked: true }), item("c")] }]);
    expect(html).toBe(
      '<ul class="ni-todo"><li class="ni-todo-item ni-done"><label><input type="checkbox" disabled checked><span class="ni-todo-body"><span class="ni-todo-line"><span class="ni-todo-text">a&lt;b</span></span></span></label></li>' +
        '<li class="ni-todo-item"><label><input type="checkbox" disabled><span class="ni-todo-body"><span class="ni-todo-line"><span class="ni-todo-text">c</span></span></span></label></li></ul>',
    );
  });
});
