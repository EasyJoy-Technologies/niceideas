import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as issueRoute } from "@/app/api/internal/v1/nicenote/posts/[id]/view-tickets/route";
import { POST as exchangeRoute } from "@/app/auth/app-ticket/route";
import { GET as embedGet, POST as embedPost } from "@/app/p/[slug]/embed/route";
import { GET as mediaRoute } from "@/app/p/[slug]/media/[...key]/route";
import { resetConfigForTests } from "@/server/config/env";
import { runMaintenance } from "@/server/maintenance/run-maintenance";
import { postRuntime } from "@/server/posts/runtime";
import { setPostVisibility } from "@/server/posts/set-visibility";
import { isMediaSignatureValid, signMedia } from "@/server/posts/media-signature";
import { ensureProfile } from "@/server/profiles/ensure-profile";
import { serviceHeaders } from "@/server/service-auth/signature";
import { params } from "../../helpers/api";
import { startAppContext } from "../../helpers/app-context";
import { publishAs, uploadAs } from "../../helpers/publish";

/** View tickets for NiceNote web's iframe (contract niceideas-share.md §11; plan docs/plan/2026-12-30-share-embed.md §6). */
const KEY = "v".repeat(40);
const SERVICE = "nicematrix-test";
const BASE = "http://localhost:3000";
const PARENT = "https://nicenote.example";
const ENV = { NICEMATRIX_SHARE_KEY: KEY, NICEMATRIX_SHARE_SERVICES: SERVICE, EMBED_PARENT_ORIGIN: PARENT };
let ctx: Awaited<ReturnType<typeof startAppContext>>;
let post: { id: string; slug: string };
let other: { id: string; slug: string };
const logs: string[] = [];

beforeAll(async () => {
  Object.assign(process.env, ENV);
  ctx = await startAppContext();
  for (const id of ["vt-author", "vt-other"]) await ensureProfile(ctx.db, id);
  const mediaId = await uploadAs(ctx, "vt-author", await sharp({ create: { width: 64, height: 48, channels: 3, background: "#336699" } }).png().toBuffer());
  post = await publishAs(ctx, "vt-author", { version: 1, blocks: [{ type: "text", text: "Only for my eyes" }, { type: "image", mediaId }] });
  other = await publishAs(ctx, "vt-author", { version: 1, blocks: [{ type: "text", text: "Another one" }] });
  // Shares from NiceNote, for the author only (their media leave the public store).
  for (const p of [post, other]) {
    await setPostVisibility(postRuntime(), p.id, "private");
    await ctx.db.updateTable("post").set({ source: "nicenote", share_id: randomUUID(), sync_mode: "follow", media_state: "complete" } as never).where("id", "=", p.id).execute();
  }
  vi.spyOn(console, "info").mockImplementation((line: string) => void logs.push(line));
});
afterAll(async () => {
  vi.restoreAllMocks();
  for (const k of Object.keys(ENV)) delete process.env[k];
  resetConfigForTests();
  await ctx?.stop();
});

function issue(id: string, userId: string) {
  const path = `/api/internal/v1/nicenote/posts/${id}/view-tickets`;
  const body = JSON.stringify({ userId });
  const headers = { "content-type": "application/json", ...serviceHeaders(KEY, SERVICE, "POST", path, body) };
  return issueRoute(new Request(`${BASE}${path}`, { method: "POST", headers, body }), params({ id }));
}
const issued = async (p = post) => (await (await issue(p.id, "vt-author")).json()) as { ticket: string; expiresAt: string; embedUrl: string };
/** As the browser sends NiceNote web's form: cross-site, `Origin: null`. */
async function open(ticket: string, { slug = post.slug, query = "?frame=1&theme=dark&hl=en", headers = {} as Record<string, string> } = {}) {
  const res = await embedPost(
    new Request(`${BASE}/p/${slug}/embed${query}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: "null", "sec-fetch-site": "cross-site", ...headers },
      body: new URLSearchParams({ ticket }).toString(),
    }),
    params({ slug }),
  );
  return { res, html: await res.text() };
}
const setPost = (values: Record<string, unknown>) => ctx.db.updateTable("post").set(values as never).where("id", "=", post.id).execute();
const media = (path: string) => {
  const url = new URL(path, BASE);
  const [, , slug, , ...key] = url.pathname.split("/");
  return mediaRoute(new Request(url), { params: Promise.resolve({ slug, key }) });
};

describe("issuing", () => {
  it("gives the author a ticket for the embedded page; only its hash is stored, never logged", async () => {
    const res = await issue(post.id, "vt-author");
    expect(res.status).toBe(201);
    const { ticket, expiresAt, embedUrl } = (await res.json()) as Awaited<ReturnType<typeof issued>>;
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(embedUrl).toBe(`${BASE}/p/${post.slug}/embed?frame=1`);
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(50_000);
    expect(Date.parse(expiresAt) - Date.now()).toBeLessThan(65_000);
    expect(JSON.stringify(await ctx.db.selectFrom("view_ticket").selectAll().execute())).not.toContain(ticket);
    expect(logs.join("\n")).toContain('"action":"issue"');
    expect(logs.join("\n")).not.toContain(ticket);
  });

  it("refuses with the contract's codes; not the author is never a 404", async () => {
    const code = async (r: Response) => [r.status, ((await r.json()) as { error: { code: string } }).error.code];
    expect(await code(await issue(post.id, "vt-other"))).toEqual([403, "post.not_author"]);
    expect(await code(await issue(randomUUID(), "vt-author"))).toEqual([404, "post.not_found"]);
    await setPost({ status: "removed" });
    expect(await code(await issue(post.id, "vt-author"))).toEqual([409, "post.removed"]);
    await setPost({ status: "unpublished" });
    expect(await code(await issue(post.id, "vt-author"))).toEqual([409, "post.unpublished"]);
    await setPost({ status: "active" });
    await ctx.db.updateTable("profile").set({ status: "deleting" }).where("user_id", "=", "vt-author").execute();
    expect(await code(await issue(post.id, "vt-author"))).toEqual([409, "user.deleting"]);
    await ctx.db.updateTable("profile").set({ status: "active" }).where("user_id", "=", "vt-author").execute();
    const unsigned = await issueRoute(new Request(`${BASE}/api/internal/v1/nicenote/posts/${post.id}/view-tickets`, { method: "POST", body: "{}" }), params({ id: post.id }));
    expect(unsigned.status).toBe(401);
  });
});

describe("opening", () => {
  it("shows the author every audience's post: read-only, framable by NiceNote web, no session, not stored", async () => {
    for (const visibility of ["private", "friends", "followers", "link", "public"]) {
      await setPost({ visibility });
      const { res, html } = await open((await issued()).ticket);
      expect([visibility, res.status]).toEqual([visibility, 200]);
      expect(html).toContain("Only for my eyes");
      expect(html).toContain('data-embed-state="ok"');
      expect(html).not.toMatch(/<form|<button|<input|<textarea|<dialog|<details/);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("content-security-policy")).toContain(`frame-ancestors ${PARENT}`);
      // Without the ticket the post is as closed as before.
      const without = await embedGet(new Request(`${BASE}/p/${post.slug}/embed?frame=1`), params({ slug: post.slug }));
      expect(without.status).toBe(visibility === "private" ? 404 : visibility === "friends" || visibility === "followers" ? 403 : 200);
    }
    await setPost({ visibility: "private" });
    // The read-only page even when the address lacks `frame=1`.
    expect((await open((await issued()).ticket, { query: "" })).html).not.toContain("<form");
  });

  it("works once, for 60 seconds, for its own post only", async () => {
    const refused = async (r: ReturnType<typeof open>) => {
      const { res, html } = await r;
      expect(res.status).toBe(404);
      expect(html).toContain('data-embed-state="ticket_invalid"');
      expect(html).not.toContain("Only for my eyes");
      expect(res.headers.get("cache-control")).toBe("no-store");
    };
    const { ticket } = await issued();
    const both = await Promise.all([open(ticket), open(ticket)]);
    expect(both.map((r) => r.res.status).sort()).toEqual([200, 404]);
    await refused(open(ticket));
    const late = await issued();
    await ctx.db.updateTable("view_ticket").set({ expires_at: new Date(Date.now() - 1000) }).where("used_at", "is", null).execute();
    await refused(open(late.ticket));
    // Another post's ticket is refused and used up.
    const theirs = await issued(other);
    await refused(open(theirs.ticket));
    expect((await open(theirs.ticket, { slug: other.slug })).res.status).toBe(404);
    await refused(open("x".repeat(43)));
    await refused(open(""));
    await refused(open((await issued()).ticket, { headers: { "content-type": "application/json" } }));
    // A made-up address answers the same.
    await refused(open("x".repeat(43), { slug: "zzzzzzzzzzzzzz" }));
    expect(logs.filter((l) => l.includes('"view_ticket"')).join("\n")).toMatch(/"used"[\s\S]*"expired"[\s\S]*"other_post"[\s\S]*"unknown"/);
  });

  it("cannot sign anyone in", async () => {
    const { ticket } = await issued();
    const res = await exchangeRoute(new Request(`${BASE}/auth/app-ticket`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ticket, next: "/" }).toString() }));
    expect(res.headers.get("set-cookie") ?? "").not.toMatch(/ni_sid=[^;]/);
    expect((await open(ticket)).res.status).toBe(200);
  });

  it("a post still being prepared does not reload itself (the ticket is used up)", async () => {
    await setPost({ status: "preparing" });
    const { res, html } = await open((await issued()).ticket);
    expect(res.status).toBe(200);
    expect(html).toContain('data-embed-state="preparing"');
    expect(html).not.toContain("http-equiv");
    await setPost({ status: "active" });
  });

  it("maintenance deletes expired tickets", async () => {
    await issued();
    await ctx.db.updateTable("view_ticket").set({ expires_at: new Date(Date.now() - 1000) }).execute();
    await runMaintenance(ctx.db, ctx.stores);
    expect(await ctx.db.selectFrom("view_ticket").select("id_hash").execute()).toHaveLength(0);
  });
});

describe("signed media", () => {
  it("each file opens with its own signature, an hour, while the post is live", async () => {
    const { html } = await open((await issued()).ticket);
    const src = html.match(/href="(\/p\/[^"]+\/media\/[^"]+)"/)![1];
    expect(src).toMatch(/\?sig=\d+\.[A-Za-z0-9_-]{32}$/);
    // Every private file on the page is signed, srcset entries included.
    expect(html.match(/\/media\/m\/[^\s",]+/g)!.every((u) => u.includes("?sig="))).toBe(true);
    const ok = await media(src);
    expect(ok.status).toBe(200);
    await ok.arrayBuffer();
    expect((await media(src.split("?")[0])).status).toBe(404);
    expect((await media(src.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).status).toBe(404);
    expect((await media(src.replace(post.slug, other.slug))).status).toBe(404);
    await setPost({ status: "unpublished" });
    expect((await media(src)).status).toBe(404);
    await setPost({ status: "active" });
  });

  it("checks the file, the post and the time", () => {
    const now = Date.now();
    const sig = signMedia("slug", "m/a.webp", now).slice(4);
    expect(isMediaSignatureValid("slug", "m/a.webp", sig, now + 3_590_000)).toBe(true);
    expect(isMediaSignatureValid("slug", "m/a.webp", sig, now + 3_601_000)).toBe(false);
    expect(isMediaSignatureValid("slug", "m/b.webp", sig, now)).toBe(false);
    expect(isMediaSignatureValid("slug2", "m/a.webp", sig, now)).toBe(false);
    expect(isMediaSignatureValid("slug", "m/a.webp", sig.replace(/^\d/, "9"), now)).toBe(false);
    for (const bad of [null, "", "1.2", `${"9".repeat(13)}.${"a".repeat(32)}`]) expect(isMediaSignatureValid("slug", "m/a.webp", bad, now)).toBe(false);
  });
});
