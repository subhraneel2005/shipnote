import { getMemberUrn, liFetch, linkedinError } from "./client";

/**
 * Create a first-level comment on a post.
 * Requires the `w_member_social_feed` scope (or equivalent access).
 */
export async function createComment(
  postUrn: string,
  text: string
): Promise<string | null> {
  const actor = await getMemberUrn();
  const { res, data } = await liFetch<{ id?: string; commentUrn?: string }>(
    `/rest/socialActions/${encodeURIComponent(postUrn)}/comments`,
    {
      method: "POST",
      body: JSON.stringify({
        actor,
        object: postUrn,
        message: { text: text.slice(0, 1200) }
      })
    }
  );

  if (!res.ok) throw await linkedinError(res);
  return res.headers.get("x-restli-id") || data?.id || null;
}
