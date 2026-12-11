import fs from "node:fs";

import { z } from "zod";

import { all, get, run } from "@/lib/db";
import {
  bestSourceUrl,
  buildSources,
  defaultSince,
  recentPublishedPosts
} from "@/lib/context";
import { saveCarouselPdf } from "@/lib/carousel";
import { createComment } from "@/lib/linkedin/comments";
import { getConnection } from "@/lib/linkedin/oauth";
import { uploadDocument, uploadImage } from "@/lib/linkedin/media";
import {
  createPost,
  deletePost,
  postUrl,
  updatePostCommentary,
  type PostMedia
} from "@/lib/linkedin/posts";
import { runAgentJson } from "@/lib/opencode/ai";
import { buildCarouselOnlyPrompt, buildDraftPrompt } from "@/lib/prompt";
import { getSettings } from "@/lib/settings";
import type {
  AppSettings,
  CarouselData,
  CommitInfo,
  DraftRow,
  DraftStatus,
  MediaKind,
  ParsedDraft,
  PostLength,
  RepoSource,
  SessionSource
} from "@/lib/types";
import { safeJsonParse, toJson, uid } from "@/lib/util";

const str = z.string().nullish().transform((value) => value ?? "");
const strArray = z
  .array(z.string())
  .nullish()
  .transform((value) => value ?? []);

const carouselSchema = z
  .object({
    title: str,
    subtitle: str,
    slides: z
      .array(z.object({ heading: str, body: str }))
      .nullish()
      .transform((value) => value ?? []),
    cta: str
  })
  .nullish()
  .transform((value) => value ?? null);

const generatedSchema = z.object({
  angle: str,
  hook: str,
  commentary: str,
  hashtags: strArray,
  first_comment: str,
  carousel: carouselSchema,
  image_prompt: str,
  why_it_works: str
});

type Generated = z.infer<typeof generatedSchema>;

function validateGenerated(value: unknown): Generated {
  return generatedSchema.parse(value);
}

function cleanText(value: string): string {
  return (value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s*--\s*/g, ", ")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\bI\b(?!\/)/g, "i")
    .replace(/,\s*,/g, ",")
    .replace(/\s+,/g, ",")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/\s+([.,!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeGenerated(generated: Generated): Generated {
  const carousel = generated.carousel
    ? {
        ...generated.carousel,
        title: cleanText(generated.carousel.title || ""),
        subtitle: cleanText(generated.carousel.subtitle || ""),
        cta: cleanText(generated.carousel.cta || ""),
        slides: generated.carousel.slides.map((slide) => ({
          heading: cleanText(slide.heading || ""),
          body: cleanText(slide.body || "")
        }))
      }
    : null;

  return {
    ...generated,
    angle: cleanText(generated.angle),
    hook: cleanText(generated.hook),
    commentary: cleanText(generated.commentary),
    first_comment: cleanText(generated.first_comment),
    why_it_works: cleanText(generated.why_it_works),
    image_prompt: cleanText(generated.image_prompt),
    carousel
  };
}

function normalizeHashtags(raw: string[], max: number): string[] {
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item || "")
      .trim()
      .replace(/^#+/, "")
      .replace(/[^A-Za-z0-9_]/g, "");
    if (!clean) continue;
    const tag = `#${clean}`;
    if (out.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
      continue;
    }
    out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

const LENGTH_MAX: Record<PostLength, number> = {
  brief: 280,
  short: 1000,
  medium: 1500,
  long: 2000
};

function isPostLength(value: string | null | undefined): value is PostLength {
  return (
    value === "brief" ||
    value === "short" ||
    value === "medium" ||
    value === "long"
  );
}

function normalizeCarouselPages(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 8;
  return Math.min(10, Math.max(2, Math.round(value / 2) * 2));
}

function contentSlidesForPages(pages: number): number {
  return Math.max(0, pages - 2);
}

function limitCarousel(carousel: CarouselData, pages: number): CarouselData {
  return {
    ...carousel,
    slides: carousel.slides.slice(0, contentSlidesForPages(pages))
  };
}

function trimToLength(text: string, length: PostLength): string {
  const max = LENGTH_MAX[length];
  if (text.length <= max) return text;

  const slice = text.slice(0, max);
  const newline = slice.lastIndexOf("\n");
  const sentence = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? ")
  );
  const cut = Math.max(newline, sentence);

  if (cut > max * 0.55) {
    return slice.slice(0, sentence >= newline ? cut + 1 : cut).trim();
  }

  const space = slice.lastIndexOf(" ");
  return slice.slice(0, space > 0 ? space : max).trim();
}

function firstUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s)]+/i);
  return match ? match[0] : null;
}

function buildFirstComment(
  generated: Generated,
  repos: RepoSource[],
  settings: AppSettings
): string {
  if (settings.linkMode !== "first_comment") return "";

  const sourceUrl = bestSourceUrl(repos);
  let comment = (generated.first_comment || "").trim();

  if (sourceUrl) {
    if (!/https?:\/\//i.test(comment)) {
      comment = comment ? `${comment}\n\n${sourceUrl}` : `Source: ${sourceUrl}`;
    } else if (!comment.includes(sourceUrl)) {
      comment = `${comment}\n\n${sourceUrl}`.trim();
    }
  }

  return comment;
}

export function composeCommentary(
  draft: Pick<ParsedDraft, "commentary" | "hashtags" | "first_comment">,
  settings: AppSettings
): string {
  let body = (draft.commentary || "").trim();
  // Drop a trailing hashtag block the model may have repeated in the body.
  body = body.replace(/\n+(?:#[A-Za-z0-9_]+\s*){2,}$/u, "").trim();

  if (settings.linkMode === "body") {
    const url = firstUrl(draft.first_comment);
    if (url && !body.includes(url)) {
      body = `${body}\n\n${url}`;
    }
  }

  const tags = normalizeHashtags(draft.hashtags || [], settings.hashtagCount);
  const suffix = tags.length ? `\n\n${tags.join(" ")}` : "";

  const limit = 3000;
  if (body.length + suffix.length > limit) {
    body = body.slice(0, Math.max(0, limit - suffix.length - 2)).trimEnd() + "…";
  }

  return `${body}${suffix}`.trim();
}

export function rowToDraft(row: DraftRow): ParsedDraft {
  return {
    ...row,
    hashtags: safeJsonParse<string[]>(row.hashtags, []),
    carousel: safeJsonParse<CarouselData | null>(row.carousel_json, null),
    sourceSessions: safeJsonParse<SessionSource[]>(row.source_sessions, []),
    sourceRepos: safeJsonParse<RepoSource[]>(row.source_repos, []),
    commits: safeJsonParse<CommitInfo[]>(row.commits_json, []),
    warnings: safeJsonParse<string[]>(row.warnings, [])
  };
}

export function getDraft(id: string): ParsedDraft | null {
  const row = get<DraftRow>("SELECT * FROM drafts WHERE id = ?", id);
  return row ? rowToDraft(row) : null;
}

export function listDrafts(options: {
  status?: DraftStatus;
  limit?: number;
} = {}): ParsedDraft[] {
  const limit = options.limit ?? 50;
  const rows = options.status
    ? all<DraftRow>(
        "SELECT * FROM drafts WHERE status = ? ORDER BY created_at DESC LIMIT ?",
        options.status,
        limit
      )
    : all<DraftRow>(
        "SELECT * FROM drafts ORDER BY created_at DESC LIMIT ?",
        limit
      );
  return rows.map(rowToDraft);
}

export function createBlankDraft(commentary = ""): ParsedDraft {
  const now = Date.now();
  const id = uid("draft");
  const settings = getSettings();
  run(
    `INSERT INTO drafts (id, created_at, updated_at, status, commentary, media_kind, carousel_theme, carousel_pages, post_length)
     VALUES (?, ?, ?, 'draft', ?, 'none', ?, ?, ?)`,
    id,
    now,
    now,
    commentary,
    settings.carouselTheme,
    settings.carouselPages,
    settings.postLength
  );
  return getDraft(id)!;
}

export interface DraftPatch {
  commentary?: string;
  hashtags?: string[];
  first_comment?: string | null;
  angle?: string | null;
  reasoning?: string | null;
  media_kind?: MediaKind;
  media_path?: string | null;
  media_alt?: string | null;
  media_title?: string | null;
  carousel?: CarouselData | null;
  carousel_theme?: string;
  carousel_pages?: number;
  post_length?: string;
  instructions?: string | null;
  status?: DraftStatus;
  error?: string | null;
  warnings?: string[];
  linkedin_urn?: string | null;
  linkedin_url?: string | null;
  published_at?: number | null;
}

export function updateDraft(id: string, patch: DraftPatch): ParsedDraft {
  const fields: string[] = [];
  const values: unknown[] = [];

  const set = (column: string, value: unknown) => {
    fields.push(`${column} = ?`);
    values.push(value);
  };

  if (patch.commentary !== undefined) set("commentary", patch.commentary);
  if (patch.hashtags !== undefined) set("hashtags", toJson(patch.hashtags));
  if (patch.first_comment !== undefined) set("first_comment", patch.first_comment);
  if (patch.angle !== undefined) set("angle", patch.angle);
  if (patch.reasoning !== undefined) set("reasoning", patch.reasoning);
  if (patch.media_kind !== undefined) set("media_kind", patch.media_kind);
  if (patch.media_path !== undefined) set("media_path", patch.media_path);
  if (patch.media_alt !== undefined) set("media_alt", patch.media_alt);
  if (patch.media_title !== undefined) set("media_title", patch.media_title);
  if (patch.carousel !== undefined) set("carousel_json", toJson(patch.carousel));
  if (patch.carousel_theme !== undefined) set("carousel_theme", patch.carousel_theme);
  if (patch.carousel_pages !== undefined) set("carousel_pages", patch.carousel_pages);
  if (patch.post_length !== undefined) set("post_length", patch.post_length);
  if (patch.instructions !== undefined) set("instructions", patch.instructions);
  if (patch.status !== undefined) set("status", patch.status);
  if (patch.error !== undefined) set("error", patch.error);
  if (patch.warnings !== undefined) set("warnings", toJson(patch.warnings));
  if (patch.linkedin_urn !== undefined) set("linkedin_urn", patch.linkedin_urn);
  if (patch.linkedin_url !== undefined) set("linkedin_url", patch.linkedin_url);
  if (patch.published_at !== undefined) set("published_at", patch.published_at);

  if (fields.length === 0) return getDraft(id)!;

  set("updated_at", Date.now());
  run(`UPDATE drafts SET ${fields.join(", ")} WHERE id = ?`, ...values, id);
  return getDraft(id)!;
}

export function discardDraft(id: string): ParsedDraft {
  return updateDraft(id, { status: "discarded" });
}

export interface GenerateDraftOptions {
  sessionIds?: string[];
  sinceMs?: number;
  model?: string;
  instructions?: string;
  variant?: boolean;
  includeCarousel?: boolean;
  postLength?: PostLength;
  carouselPages?: number;
}

export async function generateDraft(
  options: GenerateDraftOptions = {}
): Promise<ParsedDraft> {
  const settings = getSettings();
  const model = options.model || settings.model;
  const sinceMs = options.sinceMs ?? defaultSince();
  const postLength = options.postLength ?? settings.postLength;
  const includeCarousel = options.includeCarousel ?? settings.autoCarousel;
  const carouselPages = normalizeCarouselPages(
    options.carouselPages ?? settings.carouselPages
  );
  const effectiveSettings: AppSettings = {
    ...settings,
    autoCarousel: includeCarousel,
    carouselPages
  };

  const sources = await buildSources({
    sessionIds: options.sessionIds,
    sinceMs,
    maxChars: settings.maxContextChars
  });

  if (!sources.hasContent) {
    throw new Error(
      "No usable context in this window. The selected sessions had no readable messages and no commits were found. Pick a different session on the Sessions page, or widen the window."
    );
  }

  const prompt = buildDraftPrompt({
    contextText: sources.contextText,
    settings: effectiveSettings,
    recentPosts: recentPublishedPosts(),
    extraInstructions: options.instructions,
    variant: options.variant,
    postLength,
    carouselPages,
    source: sources
  });

  const result = await runAgentJson<Generated>(
    { model, prompt, timeoutMs: 12 * 60_000 },
    validateGenerated
  );

  if (!result.data) {
    throw new Error(
      `The writer model did not return valid JSON: ${
        result.error || "unknown parse error"
      }`
    );
  }

  const generated = sanitizeGenerated(result.data);
  if (!generated.commentary.trim()) {
    throw new Error(
      `The writer found nothing postable. ${
        generated.angle || "Try selecting more sessions or a wider window."
      }`
    );
  }

  const hashtags = normalizeHashtags(
    generated.hashtags,
    postLength === "brief" ? 0 : settings.hashtagCount
  );
  const firstComment = buildFirstComment(generated, sources.repos, settings);
  const carousel =
    includeCarousel && generated.carousel
      ? limitCarousel(generated.carousel, carouselPages)
      : null;
  const commentary = trimToLength(generated.commentary.trim(), postLength);

  const now = Date.now();
  const id = uid("draft");

  run(
    `INSERT INTO drafts
      (id, created_at, updated_at, status, commentary, hashtags, first_comment,
       angle, reasoning, media_kind, media_path, media_alt, media_title,
       carousel_json, carousel_theme, carousel_pages, post_length, source_sessions, source_repos, commits_json, context_text,
       instructions, model, linkedin_urn, linkedin_url, published_at, error, warnings)
     VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?)`,
    id,
    now,
    now,
    commentary,
    toJson(hashtags),
    firstComment || null,
    generated.angle || null,
    generated.why_it_works || generated.hook || null,
    carousel ? "document" : "none",
    null,
    null,
    carousel ? `${carousel.title || "Carousel"}.pdf` : null,
    carousel ? toJson(carousel) : null,
    settings.carouselTheme,
    carouselPages,
    postLength,
    toJson(sources.sessions),
    toJson(sources.repos),
    toJson(sources.commits),
    sources.contextText.slice(0, 120_000),
    options.instructions || null,
    model,
    toJson(sources.warnings)
  );

  const draft = getDraft(id)!;

  if (carousel) {
    try {
      const connection = getConnection();
      const pdfPath = await saveCarouselPdf(id, carousel, {
        authorName: connection?.memberName,
        themeId: settings.carouselTheme
      });
      return updateDraft(id, {
        media_kind: "document",
        media_path: pdfPath,
        media_title: `${carousel.title || "Carousel"}.pdf`,
        carousel_theme: settings.carouselTheme
      });
    } catch {
      // PDF can be regenerated at publish time.
    }
  }

  return draft;
}

export async function regenerateDraft(
  id: string,
  instructions?: string,
  options: {
    postLength?: PostLength;
    includeCarousel?: boolean;
    carouselPages?: number;
  } = {}
): Promise<ParsedDraft> {
  const existing = getDraft(id);
  if (!existing) throw new Error("Draft not found.");
  if (existing.status === "published") {
    throw new Error("This draft is already published.");
  }

  const settings = getSettings();
  const themeId = existing.carousel_theme || settings.carouselTheme;
  const postLength =
    options.postLength ??
    (isPostLength(existing.post_length)
      ? existing.post_length
      : settings.postLength);
  const includeCarousel =
    options.includeCarousel ?? Boolean(existing.carousel);
  const carouselPages = normalizeCarouselPages(
    options.carouselPages ?? existing.carousel_pages ?? settings.carouselPages
  );
  const effectiveSettings: AppSettings = {
    ...settings,
    autoCarousel: includeCarousel,
    carouselPages
  };
  let contextText = existing.context_text || "";

  if (!contextText.trim()) {
    const sources = await buildSources({
      sessionIds: existing.sourceSessions.map((session) => session.id),
      sinceMs: defaultSince(),
      maxChars: settings.maxContextChars
    });
    contextText = sources.contextText;
  }

  if (contextText.trim().length < 200 && existing.commits.length === 0) {
    throw new Error(
      "This draft has no usable saved context. Generate a new draft from the dashboard with a different session."
    );
  }

  const prompt = buildDraftPrompt({
    contextText,
    settings: effectiveSettings,
    recentPosts: recentPublishedPosts(),
    extraInstructions: instructions || existing.instructions || undefined,
    variant: true,
    postLength,
    carouselPages,
    source: {
      repos: existing.sourceRepos,
      commits: existing.commits,
      sessions: existing.sourceSessions
    }
  });

  const result = await runAgentJson<Generated>(
    { model: existing.model || settings.model, prompt, timeoutMs: 12 * 60_000 },
    validateGenerated
  );

  if (!result.data || !result.data.commentary.trim()) {
    throw new Error(
      result.error || "The writer could not produce a usable regeneration."
    );
  }

  const generated = sanitizeGenerated(result.data);
  const hashtags = normalizeHashtags(
    generated.hashtags,
    postLength === "brief" ? 0 : settings.hashtagCount
  );
  const firstComment = buildFirstComment(generated, existing.sourceRepos, settings);
  const carousel =
    includeCarousel && generated.carousel
      ? limitCarousel(generated.carousel, carouselPages)
      : null;
  const commentary = trimToLength(generated.commentary.trim(), postLength);

  const updated = updateDraft(id, {
    commentary,
    hashtags,
    first_comment: firstComment,
    angle: generated.angle || null,
    reasoning: generated.why_it_works || generated.hook || null,
    carousel,
    carousel_theme: themeId,
    carousel_pages: carouselPages,
    post_length: postLength,
    media_kind: carousel
      ? "document"
      : existing.media_kind === "document"
        ? "none"
        : existing.media_kind,
    media_path: null,
    media_title: carousel ? `${carousel.title || "Carousel"}.pdf` : existing.media_title,
    instructions: instructions || existing.instructions,
    status: "draft",
    error: null
  });

  if (carousel) {
    try {
      const connection = getConnection();
      const pdfPath = await saveCarouselPdf(id, carousel, {
        authorName: connection?.memberName,
        themeId
      });
      return updateDraft(id, {
        media_kind: "document",
        media_path: pdfPath,
        carousel_theme: themeId
      });
    } catch {
      // handled at publish time
    }
  }

  return updated;
}

export async function generateCarouselForDraft(id: string): Promise<ParsedDraft> {
  const draft = getDraft(id);
  if (!draft) throw new Error("Draft not found.");
  const settings = getSettings();
  const connection = getConnection();
  const themeId = draft.carousel_theme || settings.carouselTheme;
  const carouselPages = normalizeCarouselPages(
    draft.carousel_pages ?? settings.carouselPages
  );
  const targetSlides = contentSlidesForPages(carouselPages);

  if (!draft.carousel) {
    const result = await runAgentJson<Generated>(
      {
        model: draft.model || settings.model,
        prompt: buildCarouselOnlyPrompt({
          commentary: draft.commentary,
          settings,
          contextText: draft.context_text || undefined,
          slides: targetSlides
        }),
        timeoutMs: 6 * 60_000
      },
      validateGenerated
    );
    const cleaned = result.data ? sanitizeGenerated(result.data) : null;
    if (!cleaned?.carousel) {
      throw new Error(result.error || "The model did not return a carousel.");
    }
    const limited = limitCarousel(cleaned.carousel, carouselPages);
    updateDraft(id, {
      carousel: limited,
      media_kind: "document",
      media_title: `${limited.title || "Carousel"}.pdf`,
      carousel_theme: themeId,
      carousel_pages: carouselPages
    });
  }

  const refreshed = getDraft(id)!;
  if (!refreshed.carousel) throw new Error("No carousel data available.");

  const pdfPath = await saveCarouselPdf(id, refreshed.carousel, {
    authorName: connection?.memberName,
    themeId
  });
  return updateDraft(id, {
    media_kind: "document",
    media_path: pdfPath,
    media_title: `${refreshed.carousel.title || "Carousel"}.pdf`,
    carousel_theme: themeId
  });
}

export interface PublishResult {
  draft: ParsedDraft;
  urn: string;
  url: string;
  warnings: string[];
}

export async function publishDraft(id: string): Promise<PublishResult> {
  const draft = getDraft(id);
  if (!draft) throw new Error("Draft not found.");
  if (draft.status === "published") throw new Error("This draft is already published.");
  if (!draft.commentary.trim()) throw new Error("The draft has no commentary.");

  const connection = getConnection();
  if (!connection) {
    throw new Error("LinkedIn is not connected. Connect it in Settings first.");
  }

  const settings = getSettings();
  const themeId = draft.carousel_theme || settings.carouselTheme;
  const commentary = composeCommentary(draft, settings);
  let finalCommentary = commentary;
  const warnings = [...draft.warnings];

  let media: PostMedia | null = null;
  let mediaPath = draft.media_path;

  if (draft.media_kind === "image") {
    if (!draft.media_path || !fs.existsSync(draft.media_path)) {
      throw new Error("The image attached to this draft is missing.");
    }
    const urn = await uploadImage(draft.media_path, draft.media_alt || undefined);
    media = { kind: "image", urn, altText: draft.media_alt || undefined };
  } else if (draft.media_kind === "document") {
    // Always rebuild from the current slides so an edited carousel can never
    // publish a stale PDF.
    if (draft.carousel) {
      mediaPath = await saveCarouselPdf(id, draft.carousel, {
        authorName: connection.memberName,
        themeId
      });
    }
    if (!mediaPath || !fs.existsSync(mediaPath)) {
      throw new Error("The carousel PDF is missing. Regenerate it and try again.");
    }
    const urn = await uploadDocument(mediaPath);
    media = {
      kind: "document",
      urn,
      title: draft.media_title || draft.carousel?.title || "Carousel.pdf"
    };
  }

  let created: { urn: string; url: string };
  try {
    created = await createPost({ commentary, media });
  } catch (error) {
    updateDraft(id, {
      status: "failed",
      error: error instanceof Error ? error.message : String(error)
    });
    throw error;
  }

  if (settings.linkMode === "first_comment" && draft.first_comment?.trim()) {
    try {
      await createComment(created.urn, draft.first_comment.trim());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`First comment failed: ${message}`);
      const url = firstUrl(draft.first_comment);
      if (url && !commentary.includes(url)) {
        try {
          const withLink = `${commentary}\n\n${url}`;
          await updatePostCommentary(created.urn, withLink);
          finalCommentary = withLink;
          warnings.push("The source link was appended to the post body instead.");
        } catch (updateError) {
          warnings.push(
            `Could not append the link to the post: ${
              updateError instanceof Error ? updateError.message : String(updateError)
            }`
          );
        }
      }
    }
  }

  const now = Date.now();
  const updated = updateDraft(id, {
    status: "published",
    commentary: finalCommentary,
    linkedin_urn: created.urn,
    linkedin_url: created.url,
    published_at: now,
    media_path: mediaPath,
    carousel_theme: themeId,
    error: null,
    warnings
  });

  run(
    `INSERT INTO post_history (id, urn, commentary, kind, url, published_at, raw_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    uid("post"),
    created.urn,
    finalCommentary,
    media?.kind || "text",
    created.url,
    now,
    toJson({ urn: created.urn, warnings })
  );

  return {
    draft: updated,
    urn: created.urn,
    url: created.url,
    warnings
  };
}

export async function unpublishDraft(id: string): Promise<ParsedDraft> {
  const draft = getDraft(id);
  if (!draft) throw new Error("Draft not found.");
  if (draft.linkedin_urn) {
    await deletePost(draft.linkedin_urn);
  }
  run("DELETE FROM post_history WHERE urn = ?", draft.linkedin_urn || "");
  return updateDraft(id, {
    status: "discarded",
    linkedin_urn: null,
    linkedin_url: null
  });
}

export interface HistoryEntry {
  id: string;
  urn: string;
  commentary: string;
  kind: string;
  url: string;
  publishedAt: number;
}

export function listHistory(limit = 100): HistoryEntry[] {
  return all<{
    id: string;
    urn: string;
    commentary: string;
    kind: string;
    url: string;
    published_at: number;
  }>(
    "SELECT id, urn, commentary, kind, url, published_at FROM post_history ORDER BY published_at DESC LIMIT ?",
    limit
  ).map((row) => ({
    id: row.id,
    urn: row.urn,
    commentary: row.commentary,
    kind: row.kind,
    url: row.url,
    publishedAt: row.published_at
  }));
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  const row = get<{ urn: string }>("SELECT urn FROM post_history WHERE id = ?", id);
  if (row?.urn) {
    await deletePost(row.urn);
    run(
      `UPDATE drafts
       SET status = 'discarded', linkedin_urn = NULL, linkedin_url = NULL, updated_at = ?
       WHERE linkedin_urn = ?`,
      Date.now(),
      row.urn
    );
  }
  run("DELETE FROM post_history WHERE id = ?", id);
}

export async function editHistoryCommentary(
  id: string,
  commentary: string
): Promise<void> {
  const row = get<{ urn: string }>("SELECT urn FROM post_history WHERE id = ?", id);
  if (!row?.urn) throw new Error("Published post not found.");
  await updatePostCommentary(row.urn, commentary);
  run("UPDATE post_history SET commentary = ? WHERE id = ?", commentary, id);
  run(
    "UPDATE drafts SET commentary = ?, updated_at = ? WHERE linkedin_urn = ?",
    commentary,
    Date.now(),
    row.urn
  );
}

export async function editPublishedCommentary(
  draftId: string,
  commentary: string
): Promise<ParsedDraft> {
  const draft = getDraft(draftId);
  if (!draft?.linkedin_urn) throw new Error("This draft has no published post.");
  await updatePostCommentary(draft.linkedin_urn, commentary);
  return updateDraft(draftId, { commentary });
}

export function draftStats() {
  const counts = all<{ status: string; count: number }>(
    "SELECT status, COUNT(*) AS count FROM drafts GROUP BY status"
  );
  const pending = all<{ count: number }>(
    "SELECT COUNT(*) AS count FROM drafts WHERE status = 'draft'"
  )[0]?.count || 0;
  const last = all<{ published_at: number }>(
    "SELECT published_at FROM post_history ORDER BY published_at DESC LIMIT 1"
  )[0]?.published_at || null;
  const publishedPosts =
    all<{ count: number }>("SELECT COUNT(*) AS count FROM post_history")[0]
      ?.count || 0;
  return {
    pending,
    counts: Object.fromEntries(counts.map((row) => [row.status, row.count])),
    publishedPosts,
    lastPublishedAt: last
  };
}

/** Draft shape safe to send to the dashboard (drops the heavy context blob). */
export function publicDraft(draft: ParsedDraft) {
  const { context_text, ...rest } = draft;
  void context_text;
  return rest;
}

export function latestPendingDraft(): ParsedDraft | null {
  const row = get<{ id: string }>(
    "SELECT id FROM drafts WHERE status = 'draft' ORDER BY created_at DESC LIMIT 1"
  );
  return row ? getDraft(row.id) : null;
}

export { postUrl };
