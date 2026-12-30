import { assertAuthorActive } from "@/server/accounts/author-gate";
import type { Db } from "@/server/db/client";
import { ApiError } from "@/server/http/errors";
import { postUrl } from "@/server/posts/post-dto";
import { embedFramePath } from "@/server/share/embed";
import { issueViewTicket } from "@/server/share/view-ticket";
import { assertShareOpen, loadShare } from "./manage-share";
import type { ViewTicketInput } from "./requests";

/**
 * POST /posts/{id}/view-tickets (contract niceideas-share.md §11.2): a new view ticket per call, for the post's
 * author. Someone else is 403 `post.not_author`, not 404: the backend takes a 404 as "deleted" and withdraws the
 * share. Written under the profile lock, so a deletion request committed meanwhile wins (409 `user.deleting`).
 */
export async function createViewTicket(db: Db, postId: string, input: ViewTicketInput): Promise<{ ticket: string; expiresAt: Date; embedUrl: string }> {
  const post = await loadShare(db, postId);
  if (post.author_id !== input.userId) throw new ApiError("post.not_author", 403);
  assertShareOpen(post);
  const issued = await db.transaction().execute(async (trx) => {
    await assertAuthorActive(trx, input.userId);
    return issueViewTicket(trx, post.id, input.userId);
  });
  return { ...issued, embedUrl: `${postUrl(post.slug)}${embedFramePath}` };
}
