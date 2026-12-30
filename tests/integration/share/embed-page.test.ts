import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as commentRoute } from "@/app/api/v1/p/[slug]/comments/route";
import { GET as embedRoute } from "@/app/p/[slug]/embed/route";
import { GET as pageRoute } from "@/app/p/[slug]/route";
import { startSession } from "@/server/auth/web/session";
import { resetConfigForTests } from "@/server/config/env";
import { ensureProfile } from "@/server/profiles/ensure-profile";
import { jsonRequest, params } from "../../helpers/api";
import { startAppContext } from "../../helpers/app-context";
import { publishAs } from "../../helpers/publish";

/** Embedded post page for NiceNote's "My shares" (plan docs/plan/2026-12-30-share-embed.md, step 1). */
const BASE = "http://localhost:3000";
const PARENT = "https://nicenote.example";
let ctx: Awaited<ReturnType<typeof startAppContext>>;
let author = "";
let slug = "";

const config = (env: Record<string, string>) => {
  Object.assign(process.env, env);
  resetConfigForTests();
};

beforeAll(async () => {
  ctx = await startAppContext();
  await ensureProfile(ctx.db, "emb-author");
  author = (await startSession(ctx.db, "emb-author")).split(";")[0];
  slug = (await publishAs(ctx, "emb-author", { version: 1, blocks: [{ type: "text", text: "A morning at the lake" }] })).slug;
  const said = await commentRoute(jsonRequest("POST", "/x", null, { body: "Lovely" }, { origin: BASE, cookie: author }), params({ slug }));
  expect(said.status).toBe(201);
});
beforeEach(() => config({ EMBED_PARENT_ORIGIN: `${PARENT}/`, ANALYTICS_GA4_ID: "G-TEST1234" }));
afterAll(async () => {
  delete process.env.EMBED_PARENT_ORIGIN;
  delete process.env.ANALYTICS_GA4_ID;
  resetConfigForTests();
  await ctx?.stop();
});

const get = (path: string, headers: Record<string, string>) => new Request(`${BASE}${path}`, { headers: { "accept-language": "en", ...headers } });
async function embed(query = "", headers: Record<string, string> = {}, at = slug) {
  const res = await embedRoute(get(`/p/${at}/embed${query}`, headers), params({ slug: at }));
  return { res, html: await res.text(), csp: res.headers.get("content-security-policy") ?? "" };
}
const setPost = (values: Record<string, unknown>, at = slug) => ctx.db.updateTable("post").set(values as never).where("slug", "=", at).execute();
const SITE_PARTS = ["ni-hdr", "ni-ftr", "ni-back", "ni-rail", "ni-aside", "ni-tabs", "ni-consent", "ni-share", "ni-more", "ni-follow", "G-TEST1234", "googletagmanager", "og:image", "canonical"];

describe("embedded post page", () => {
  it("shows the post and comments without the site, in an app with the session and working controls", async () => {
    const { res, html, csp } = await embed("?theme=dark&hl=zh-Hans", { cookie: `${author}; ni_theme=light` });
    expect(res.status).toBe(200);
    expect(html).toContain("A morning at the lake");
    expect(html).toContain("Lovely");
    for (const part of SITE_PARTS) expect(html).not.toContain(part);
    // Address, not cookies; nothing stored, no redirect.
    expect(html).toContain('<html lang="zh-Hans"');
    expect(html).toMatch(/dark\.css\?v=[^"]+">/);
    expect(res.headers.get("set-cookie")).toBeNull();
    // The author's own controls, never framable.
    expect(html).toContain('data-like="post"');
    expect(html).toContain('data-bookmark="');
    expect(html).toContain("data-repost-menu");
    expect(html).toContain('<form class="ni-composer"');
    expect(html).toContain('id="ni-report"');
    expect(html).not.toContain("<base");
    expect(html).not.toContain("embed.js");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("google");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("referrer-policy")).toBe("same-origin");
  });

  it("app, signed out: signing in returns to the embedded page with its theme and language", async () => {
    const { html } = await embed("?theme=dark&hl=en&utm=x");
    expect(html).toContain(`/auth/sign-in?next=${encodeURIComponent(`/p/${slug}/embed?theme=dark&hl=en`)}`);
    expect((await embed("?theme=purple", { cookie: "ni_theme=dark" })).html).toContain('media="(prefers-color-scheme: dark)"');
  });

  it("?frame=1: framable by NiceNote web only, read-only, every action opens NiceIdeas", async () => {
    // Cookies are ignored even when a browser sends them.
    const { res, html, csp } = await embed("?frame=1&theme=light&hl=en", { cookie: author });
    expect(res.status).toBe(200);
    expect(csp).toMatch(/frame-ancestors https:\/\/nicenote\.example$/);
    expect(html).not.toMatch(/<form|<button|<input|<textarea|<dialog|<details/);
    for (const part of SITE_PARTS) expect(html).not.toContain(part);
    expect(html).toContain('<base target="_blank">');
    expect(html).toContain('href="#comments" target="_self"');
    const signIn = `href="/auth/sign-in?next=${encodeURIComponent(`/p/${slug}`)}"`;
    // Like, repost, bookmark in both rows; comment box; like and reply under the comment.
    expect(html.split(signIn).length - 1).toBe(9);
    expect(html).toContain('class="ni-cmt-open"');
    expect(html).toContain(`data-embed-parent="${PARENT}" data-embed-slug="${slug}" data-embed-state="ok"`);
    expect(html).toContain("/scripts/embed.js");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("nobody can frame it when no origin is configured; normal pages are never framable", async () => {
    delete process.env.EMBED_PARENT_ORIGIN;
    resetConfigForTests();
    const off = await embed("?frame=1");
    expect(off.csp).toContain("frame-ancestors 'none'");
    expect(off.html).not.toContain("data-embed-parent");
    config({ EMBED_PARENT_ORIGIN: PARENT });
    const normal = await pageRoute(get(`/p/${slug}?frame=1`, {}), params({ slug }));
    expect(normal.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    const html = await normal.text();
    expect(html).toContain("ni-hdr");
    expect(html).not.toContain("ni-embed");
  });

  it("mainland China: links go straight to the post (no sign-in there)", async () => {
    const { res, html } = await embed("?frame=1", { "cf-ipcountry": "CN" });
    expect(res.status).toBe(200);
    expect(html).not.toContain("/auth/sign-in");
    expect(html).toContain(`<a class="ni-cmt-open" href="/p/${slug}"`);
  });

  it("closed comments show the note, not the link", async () => {
    await setPost({ comments_mode: "closed" });
    expect((await embed("?frame=1")).html).not.toContain("ni-cmt-open");
    await setPost({ comments_mode: "signed_in" });
    expect((await embed("?frame=1")).html).toContain("ni-cmt-open");
    expect((await embed("?frame=1", { "cf-ipcountry": "CN" })).html).not.toContain("ni-cmt-open");
    await setPost({ comments_mode: "open" });
  });

  it("every other state has an embedded page and says which", async () => {
    const states: [Record<string, unknown>, number, string][] = [
      [{ visibility: "private" }, 404, "not_found"],
      [{ visibility: "friends" }, 403, "locked"],
      [{ visibility: "followers" }, 403, "locked"],
      [{ visibility: "link" }, 200, "ok"],
      [{ visibility: "public", status: "preparing" }, 200, "preparing"],
      [{ status: "removed" }, 410, "gone"],
    ];
    for (const [values, status, state] of states) {
      await setPost(values);
      const { res, html, csp } = await embed("?frame=1", { cookie: author });
      expect([values, res.status]).toEqual([values, status]);
      expect(html).toContain(`data-embed-state="${state}"`);
      expect(html).toContain('class="ni-embed"');
      expect(html).not.toMatch(/ni-hdr|ni-ftr|<form|<button/);
      expect(csp).toContain(PARENT);
    }
    await setPost({ status: "active", visibility: "private" });
    // In the app the author sees the private post: like and comments only.
    const own = await embed("", { cookie: author });
    expect(own.res.status).toBe(200);
    expect(own.html).toContain("ni-private-note");
    expect(own.html).not.toContain("data-bookmark");
    await setPost({ visibility: "public" });
    const bad = await embed("?frame=1", {}, "nope%22");
    expect(bad.res.status).toBe(404);
    expect(bad.html).toContain('data-embed-state="not_found"');
  });
});
