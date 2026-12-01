import { escapeHtml } from "./escape";

/**
 * Completion time of a to-do: date + 24-hour time, no seconds ("Nov 30, 2026, 21:08" /
 * "2026年11月30日 21:08"). The server writes it in UTC as a fallback; /scripts/share.js
 * re-formats `time[data-clock]` with the same options in the reader's time zone.
 */
export const TODO_DONE_AT: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

/** One to-do: `html` is the already safe body; `number` / `checkedAt` only in NiceNote documents. */
export type TodoItemHtml = { checked: boolean; html: string; number?: number; checkedAt?: string };

/** Number column widths with a CSS class (post-body.css `.ni-todo-n1` … `.ni-todo-n6`). */
const MAX_DIGITS = 6;

/** Digits of the highest to-do number in the document (0: no numbered to-do). */
export function todoNumberDigits(items: Iterable<{ number?: number }>): number {
  let max = 0;
  for (const i of items) if (i.number !== undefined && i.number > max) max = i.number;
  return max ? Math.min(String(max).length, MAX_DIGITS) : 0;
}

/** The reader-independent fallback text of a completion time (UTC; locale of the page). */
export const doneAtFormat = (locale = "en") => new Intl.DateTimeFormat(locale, { ...TODO_DONE_AT, timeZone: "UTC" });

/**
 * To-do list: checkbox → number "N." (when the document numbers its to-dos; a column as wide as
 * the document's highest number so every body starts at the same place) → body, and under a
 * completed body its completion time. Without numbers / times the list looks as before.
 */
export function todoListHtml(items: TodoItemHtml[], digits = 0, format?: Intl.DateTimeFormat): string {
  const li = items
    .map((i) => {
      const box = `<input type="checkbox" disabled${i.checked ? " checked" : ""}>`;
      const num = digits ? `<span class="ni-todo-num">${i.number === undefined ? "" : `${i.number}.`}</span>` : "";
      const at = i.checked && i.checkedAt ? doneAtHtml(i.checkedAt, format ?? doneAtFormat()) : "";
      return `<li class="ni-todo-item${i.checked ? " ni-done" : ""}"><label>${box}${num}<span class="ni-todo-body"><span class="ni-todo-text">${i.html}</span>${at}</span></label></li>`;
    })
    .join("");
  return `<ul class="ni-todo${digits ? ` ni-todo-n${digits}` : ""}">${li}</ul>`;
}

function doneAtHtml(iso: string, format: Intl.DateTimeFormat): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return `<span class="ni-todo-at">✓ <time datetime="${escapeHtml(at.toISOString())}" data-clock>${escapeHtml(format.format(at))}</time></span>`;
}
