import { DatabaseError } from "pg";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/http/errors";
import { jsonError } from "@/server/http/json";

// The route alone: no signature, no database. The push fails the way PostgreSQL fails on unstorable text.
vi.mock("@/server/nicenote/source-route", () => ({
  sourceRoute: (_name: string, handler: (req: { db: unknown; json: unknown }, ctx: unknown) => Promise<Response>) => async (request: Request, ctx: unknown) => {
    try {
      return await handler({ db: {}, json: await request.json() }, ctx);
    } catch (err) {
      if (err instanceof ApiError) return jsonError(err.code, err.status, err.details);
      return jsonError("server.internal", 500);
    }
  },
}));
vi.mock("@/server/posts/runtime", () => ({ postRuntime: () => ({ stores: {}, cacheControl: "x" }) }));
const failure = vi.hoisted(() => ({ code: "22P05" }));
vi.mock("@/server/nicenote/push-content", () => ({
  pushShareContent: async () => {
    throw Object.assign(new DatabaseError("unsupported Unicode escape sequence", 0, "error"), { code: failure.code });
  },
}));

const { PUT } = await import("@/app/api/internal/v1/nicenote/posts/[id]/content/route");
const body = JSON.stringify({ sourceRevision: 1, document: { version: 1, blocks: [{ type: "text", text: "x" }] } });
const call = () => PUT(new Request("http://localhost/x", { method: "PUT", body }), { params: Promise.resolve({ id: "p1" }) } as never);

describe("PUT /nicenote/posts/{id}/content", () => {
  it("unstorable text is a permanent 422 document.invalid, not a retryable 500", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const code of ["22P05", "22021"]) {
      failure.code = code;
      const res = await call();
      expect(res.status).toBe(422);
      expect((await res.json()).error).toEqual({ code: "document.invalid", status: 422, details: { reason: "unstorable_text" } });
    }
  });

  it("other database failures stay 500", async () => {
    failure.code = "40001";
    expect((await call()).status).toBe(500);
  });
});
