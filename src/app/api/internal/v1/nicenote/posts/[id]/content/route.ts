import { isUnstorableTextError } from "@/server/db/errors";
import { ApiError } from "@/server/http/errors";
import { jsonOk } from "@/server/http/json";
import { toSourcePostDto } from "@/server/nicenote/dto";
import { pushShareContent } from "@/server/nicenote/push-content";
import { parseBody, pushContentBody } from "@/server/nicenote/requests";
import { sourceRoute } from "@/server/nicenote/source-route";
import { postRuntime } from "@/server/posts/runtime";

/**
 * NiceMatrix backend: push the note's current content (sourceRevision orders pushes).
 * Content the database still cannot store is a permanent 422 `document.invalid`, never a
 * retryable 5xx (the backend retries 5xx forever).
 */
export const PUT = sourceRoute<RouteContext<"/api/internal/v1/nicenote/posts/[id]/content">>("nicenote.push", async ({ db, json }, ctx) => {
  const input = parseBody(pushContentBody, json);
  const { stores, cacheControl } = postRuntime();
  const postId = (await ctx.params).id;
  const result = await pushShareContent(db, stores, cacheControl, postId, input).catch((err: unknown) => {
    if (!isUnstorableTextError(err)) throw err;
    console.warn(JSON.stringify({ event: "nicenote_share", action: "push", postId, result: "document_invalid", pgCode: (err as { code?: string }).code }));
    throw new ApiError("document.invalid", 422, { reason: "unstorable_text" });
  });
  console.info(JSON.stringify({ event: "nicenote_share", action: "push", postId: result.post.id, changed: result.changed, mediaState: result.post.media_state }));
  return jsonOk({ changed: result.changed, post: toSourcePostDto(result.post) });
});
