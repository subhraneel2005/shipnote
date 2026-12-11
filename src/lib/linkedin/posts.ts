import { getMemberUrn, liFetch, linkedinError } from "./client";

export interface PostMedia {
  kind: "image" | "document";
  urn: string;
  title?: string;
  altText?: string;
}

export interface CreatePostInput {
  commentary: string;
  media?: PostMedia | null;
}

export interface CreatedPost {
  urn: string;
  url: string;
}

export function postUrl(urn: string): string {
  return `https://www.linkedin.com/feed/update/${urn}/`;
}

export async function createPost(input: CreatePostInput): Promise<CreatedPost> {
  const author = await getMemberUrn();

  const body: Record<string, unknown> = {
    author,
    commentary: input.commentary,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: []
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false
  };

  if (input.media?.urn) {
    const media: Record<string, string> = { id: input.media.urn };
    if (input.media.kind === "document" && input.media.title) {
      media.title = input.media.title;
    }
    if (input.media.kind === "image" && input.media.altText) {
      media.altText = input.media.altText;
    }
    body.content = { media };
  }

  const { res } = await liFetch("/rest/posts", {
    method: "POST",
    body: JSON.stringify(body)
  });

  if (!res.ok) throw await linkedinError(res);

  const urn =
    res.headers.get("x-restli-id") ||
    res.headers.get("X-RestLi-Id") ||
    res.headers.get("X-Restli-Id");

  if (!urn) {
    throw new Error(
      "LinkedIn created the post but did not return an x-restli-id header."
    );
  }

  return { urn, url: postUrl(urn) };
}

export async function updatePostCommentary(
  urn: string,
  commentary: string
): Promise<void> {
  const { res } = await liFetch(`/rest/posts/${encodeURIComponent(urn)}`, {
    method: "POST",
    headers: { "X-RestLi-Method": "PARTIAL_UPDATE" },
    body: JSON.stringify({ patch: { $set: { commentary } } })
  });
  if (!res.ok) throw await linkedinError(res);
}

export async function deletePost(urn: string): Promise<void> {
  const { res } = await liFetch(`/rest/posts/${encodeURIComponent(urn)}`, {
    method: "DELETE",
    headers: { "X-RestLi-Method": "DELETE" }
  });
  if (!res.ok && res.status !== 404) throw await linkedinError(res);
}

export async function getPost<T = Record<string, unknown>>(
  urn: string
): Promise<T> {
  const { res, data } = await liFetch<T>(
    `/rest/posts/${encodeURIComponent(urn)}?viewContext=AUTHOR`
  );
  if (!res.ok) throw await linkedinError(res);
  return data as T;
}
