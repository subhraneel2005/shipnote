"use client";

import {
  ExternalLink,
  FileText,
  Images,
  Info,
  LoaderCircle,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash,
  Upload,
  WandSparkles,
  X
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ThemePicker } from "@/components/ThemePicker";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiGet, apiSend, apiUpload } from "@/lib/client-api";
import type {
  CarouselData,
  MediaKind,
  ParsedDraft,
  PostLength
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { dateTime, relativeTime } from "@/lib/ui-format";

function parseTags(input: string): string[] {
  return input
    .split(/[\s,]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`));
}

function mediaUrl(absPath: string | null): string | null {
  if (!absPath) return null;
  const marker = "/data/";
  const index = absPath.indexOf(marker);
  if (index === -1) return null;
  return `/api/media/${absPath.slice(index + marker.length)}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function ComposePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const [draft, setDraft] = useState<ParsedDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<
    null | "save" | "regenerate" | "publish" | "carousel" | "upload"
  >(null);

  const [commentary, setCommentary] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [mediaKind, setMediaKind] = useState<MediaKind>("none");
  const [mediaPath, setMediaPath] = useState<string | null>(null);
  const [mediaAlt, setMediaAlt] = useState("");
  const [mediaTitle, setMediaTitle] = useState("");
  const [carousel, setCarousel] = useState<CarouselData | null>(null);
  const [theme, setTheme] = useState("desk");
  const [carouselPages, setCarouselPages] = useState(8);
  const [postLength, setPostLength] = useState<PostLength>("medium");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [instructions, setInstructions] = useState("");
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);

  const applyDraft = (next: ParsedDraft) => {
    setDraft(next);
    setCommentary(next.commentary);
    setHashtags(next.hashtags.join(" "));
    setFirstComment(next.first_comment || "");
    setMediaKind(next.media_kind);
    setMediaPath(next.media_path);
    setMediaAlt(next.media_alt || "");
    setMediaTitle(next.media_title || "");
    setCarousel(next.carousel);
    setTheme(next.carousel_theme || "desk");
    setCarouselPages(next.carousel_pages || 8);
    setPostLength(
      next.post_length === "brief" ||
        next.post_length === "short" ||
        next.post_length === "medium" ||
        next.post_length === "long"
        ? next.post_length
        : "medium"
    );
    setPreviewUrl(mediaUrl(next.media_path));
    setPublishedUrl(next.linkedin_url || null);
  };

  useEffect(() => {
    let alive = true;
    apiGet<{ draft: ParsedDraft }>(`/api/drafts/${id}`)
      .then((result) => {
        if (alive) applyDraft(result.draft);
      })
      .catch((error) => toast.error(errorText(error)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const save = async () => {
    setBusy("save");
    try {
      const result = await apiSend<{ draft: ParsedDraft }>(
        `/api/drafts/${id}`,
        "PATCH",
        {
          commentary,
          hashtags: parseTags(hashtags),
          first_comment: firstComment,
          media_kind: mediaKind,
          media_path: mediaPath,
          media_alt: mediaAlt,
          media_title: mediaTitle,
          carousel,
          carousel_theme: theme, post_length: postLength, carousel_pages: carouselPages
        }
      );
      applyDraft(result.draft);
      toast.success("Draft saved.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    setBusy("regenerate");
    try {
      await apiSend(`/api/drafts/${id}`, "PATCH", {
        commentary,
        hashtags: parseTags(hashtags),
        first_comment: firstComment,
        carousel,
        carousel_theme: theme
      });
      const result = await apiSend<{ draft: ParsedDraft }>(
        `/api/drafts/${id}/generate`,
        "POST",
        { instructions: instructions || undefined, postLength, includeCarousel: mediaKind === "document", carouselPages }
      );
      applyDraft(result.draft);
      toast.success("Regenerated with a fresh angle.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    setBusy("publish");
    try {
      const saved = await apiSend<{ draft: ParsedDraft }>(
        `/api/drafts/${id}`,
        "PATCH",
        {
          commentary,
          hashtags: parseTags(hashtags),
          first_comment: firstComment,
          media_kind: mediaKind,
          media_path: mediaPath,
          media_alt: mediaAlt,
          media_title: mediaTitle,
          carousel,
          carousel_theme: theme, post_length: postLength, carousel_pages: carouselPages
        }
      );
      applyDraft(saved.draft);

      const result = await apiSend<{
        draft: ParsedDraft;
        url: string;
        warnings: string[];
      }>(`/api/drafts/${id}/publish`, "POST");

      applyDraft(result.draft);
      toast.success(
        result.warnings.length
          ? `Published with notes: ${result.warnings.join(" · ")}`
          : "Published to LinkedIn."
      );
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const uploadImage = async (file: File) => {
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await apiUpload<{ path: string; url: string }>(
        "/api/uploads",
        form
      );
      setMediaKind("image");
      setMediaPath(result.path);
      setPreviewUrl(result.url);
      setMediaTitle(file.name);
      toast.success("Image attached. Save to keep it.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const rebuildCarousel = async () => {
    if (!carousel) return;
    setBusy("carousel");
    try {
      await apiSend(`/api/drafts/${id}`, "PATCH", {
        carousel,
        media_kind: "document",
        media_title: `${carousel.title || "Carousel"}.pdf`,
        commentary,
        hashtags: parseTags(hashtags),
        first_comment: firstComment,
        carousel_theme: theme
      });
      const result = await apiSend<{ draft: ParsedDraft }>(
        `/api/drafts/${id}/carousel`,
        "POST"
      );
      applyDraft(result.draft);
      toast.success("Carousel PDF rebuilt.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const generateCarousel = async () => {
    setBusy("carousel");
    try {
      const result = await apiSend<{ draft: ParsedDraft }>(
        `/api/drafts/${id}/carousel`,
        "POST"
      );
      applyDraft(result.draft);
      toast.success("Carousel generated.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const selectTheme = async (themeId: string) => {
    if (!draft || draft.status === "published" || busy !== null) return;
    setTheme(themeId);
    setBusy("carousel");
    try {
      await apiSend(`/api/drafts/${id}`, "PATCH", { carousel_theme: themeId });
      if (carousel && mediaKind === "document") {
        const result = await apiSend<{ draft: ParsedDraft }>(
          `/api/drafts/${id}/carousel`,
          "POST"
        );
        applyDraft(result.draft);
        toast.success("Theme applied to the carousel PDF.");
      } else {
        toast.success("Theme saved. Generate a carousel to see it.");
      }
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const discard = async () => {
    try {
      await apiSend(`/api/drafts/${id}`, "DELETE");
      router.push("/");
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const updateSlide = (index: number, field: "heading" | "body", value: string) => {
    setCarousel((current) => {
      if (!current) return current;
      const slides = current.slides.map((slide, slideIndex) =>
        slideIndex === index ? { ...slide, [field]: value } : slide
      );
      return { ...current, slides };
    });
  };

  if (loading || !draft) {
    return (
      <div>
        <div className="mb-6">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Composer
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">
            Opening the writing desk…
          </h1>
        </div>
        <Card>
          <CardContent className="flex items-center gap-3 py-6">
            <LoaderCircle
              className="size-5 motion-safe:animate-spin text-muted-foreground"
              aria-hidden
            />
            <div>
              <p className="text-sm font-medium">Loading the draft</p>
              <p className="text-xs text-muted-foreground">
                Fetching the saved content and sources.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tags = parseTags(hashtags);
  const charCount =
    commentary.trim().length + (tags.length ? tags.join(" ").length + 2 : 0);
  const isPublished = draft.status === "published";

  return (
    <div>
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Link
            href="/"
            className="text-xs text-muted-foreground hover:underline"
          >
            ← Dashboard
          </Link>
          <p className="mt-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Composer
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">
            {isPublished ? "Published Post." : "Review Draft."}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {draft.angle ||
              "Edit anything, then publish. The source link belongs in the first comment."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={save}
            disabled={busy !== null || isPublished}
          >
            {busy === "save" ? (
              <LoaderCircle
                className="size-3.5 motion-safe:animate-spin"
                aria-hidden
              />
            ) : (
              <Save className="size-3.5" aria-hidden />
            )}
            Save Draft
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={regenerate}
            disabled={busy !== null || isPublished}
          >
            {busy === "regenerate" ? (
              <LoaderCircle
                className="size-3.5 motion-safe:animate-spin"
                aria-hidden
              />
            ) : (
              <WandSparkles className="size-3.5" aria-hidden />
            )}
            Regenerate
          </Button>
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                size="sm"
                disabled={busy !== null || isPublished || !commentary.trim()}
              >
                {busy === "publish" ? (
                  <LoaderCircle
                    className="size-3.5 motion-safe:animate-spin"
                    aria-hidden
                  />
                ) : (
                  <Send className="size-3.5" aria-hidden />
                )}
                Publish
              </Button>
            }
            title="Publish to LinkedIn?"
            description="This posts now and will be visible to your network."
            confirmLabel="Publish Now"
            onConfirm={publish}
          />
        </div>
      </header>

      {isPublished && publishedUrl ? (
        <Alert className="mb-4">
          <Sparkles />
          <AlertTitle>This post is live</AlertTitle>
          <AlertDescription>
            {draft.published_at
              ? `Published ${relativeTime(draft.published_at)}.`
              : "Published to LinkedIn."}{" "}
            Edit or delete it from the archive.
          </AlertDescription>
          <AlertAction>
            <a
              href={publishedUrl}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              <ExternalLink className="size-3.5" /> Open
            </a>
          </AlertAction>
        </Alert>
      ) : null}

      {draft.status === "failed" && draft.error ? (
        <Alert variant="destructive" className="mb-4">
          <Info />
          <AlertTitle>Last publish attempt failed</AlertTitle>
          <AlertDescription>{draft.error}</AlertDescription>
        </Alert>
      ) : null}

      {draft.warnings.length ? (
        <Alert className="mb-4">
          <Info />
          <AlertTitle>Notes from generation</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {draft.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Post</CardTitle>
              <CardDescription>
                Write it like you would say it. The hashtags are appended at
                publish time.
              </CardDescription>
              <CardAction>
                <span className="text-xs text-muted-foreground">
                  {charCount} / 3000
                </span>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <Textarea
                className="min-h-[320px] text-sm leading-6"
                name="commentary"
                aria-label="Post body"
                autoComplete="off"
                value={commentary}
                onChange={(event) => setCommentary(event.target.value)}
                disabled={isPublished}
                placeholder="Write the post…"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-xs text-muted-foreground",
                    charCount > 3000 && "text-destructive"
                  )}
                >
                  {charCount} / 3000 characters
                </span>
                <span className="text-xs text-muted-foreground">
                  Hashtags append at publish.
                </span>
              </div>

              <Separator />

              <div className="grid gap-2">
                <Label htmlFor="hashtags">Hashtags</Label>
                <Input
                  id="hashtags"
                  name="hashtags"
                  autoComplete="off"
                  spellCheck={false}
                  value={hashtags}
                  onChange={(event) => setHashtags(event.target.value)}
                  disabled={isPublished}
                  placeholder="#AI #BuildInPublic #TypeScript"
                />
                <p className="text-xs text-muted-foreground">
                  Space or comma separated. The writer targets a small, relevant
                  set.
                </p>
              </div>

              <Separator />

              <div className="grid gap-2">
                <Label htmlFor="first-comment">
                  First comment {isPublished ? "" : "· source link goes here"}
                </Label>
                <Textarea
                  id="first-comment"
                  name="firstComment"
                  rows={3}
                  autoComplete="off"
                  value={firstComment}
                  onChange={(event) => setFirstComment(event.target.value)}
                  disabled={isPublished}
                  placeholder="Source: https://github.com/you/project"
                />
                <p className="text-xs text-muted-foreground">
                  A first comment usually preserves reach better than a link in
                  the body.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Media</CardTitle>
              <CardDescription>
                One attachment per post. Images upload manually; carousels
                generate as a PDF.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs
                value={mediaKind}
                onValueChange={(value) => setMediaKind(value as MediaKind)}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="none" disabled={isPublished}>
                    None
                  </TabsTrigger>
                  <TabsTrigger value="image" disabled={isPublished}>
                    Image
                  </TabsTrigger>
                  <TabsTrigger value="document" disabled={isPublished}>
                    Carousel
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="none" className="pt-3">
                  <p className="text-sm text-muted-foreground">
                    Text-only post. A carousel tends to earn more saves when the
                    work has a clear step-by-step story.
                  </p>
                </TabsContent>

                <TabsContent value="image" className="pt-3">
                  <div className="flex flex-col gap-3">
                    <label
                      className={cn(
                        buttonVariants({ variant: "outline", size: "sm" }),
                        "w-fit cursor-pointer"
                      )}
                    >
                      {busy === "upload" ? (
                        <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
                      ) : (
                        <Upload className="size-3.5" />
                      )}
                      Upload image
                      <input
                        type="file"
                        name="media"
                        accept="image/png,image/jpeg,image/gif"
                        className="hidden"
                        disabled={isPublished || busy !== null}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) uploadImage(file);
                        }}
                      />
                    </label>
                    {previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewUrl}
                        alt={mediaAlt || "Attached"}
                        width={1080}
                        height={1080}
                        loading="lazy"
                        className="max-h-64 w-full rounded-lg border object-contain"
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No image attached yet.
                      </p>
                    )}
                    <div className="grid gap-2">
                      <Label htmlFor="alt-text">Alt text</Label>
                      <Input
                        id="alt-text"
                        name="mediaAlt"
                        autoComplete="off"
                        value={mediaAlt}
                        onChange={(event) => setMediaAlt(event.target.value)}
                        disabled={isPublished}
                        placeholder="Describe the image for accessibility"
                      />
                    </div>
                    {mediaPath ? (
                      <Button
                        variant="destructive"
                        size="sm"
                        className="w-fit"
                        onClick={() => {
                          setMediaPath(null);
                          setPreviewUrl(null);
                          setMediaKind("none");
                        }}
                        disabled={isPublished}
                      >
                        <X className="size-3.5" aria-hidden /> Remove Image
                      </Button>
                    ) : null}
                  </div>
                </TabsContent>

                <TabsContent value="document" className="pt-3">
                  <div className="flex flex-col gap-4">
                    <div className="grid gap-2">
                      <Label>Theme</Label>
                      <ThemePicker value={theme} onChange={selectTheme} />
                      <p className="text-xs text-muted-foreground">
                        Changing the theme rebuilds the PDF.
                      </p>
                    </div>

                    {carousel ? (
                      <>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="grid gap-2">
                            <Label htmlFor="carousel-title">
                              Carousel title
                            </Label>
                            <Input
                              id="carousel-title"
                              value={carousel.title}
                              onChange={(event) =>
                                setCarousel({
                                  ...carousel,
                                  title: event.target.value
                                })
                              }
                              disabled={isPublished}
                            />
                          </div>
                          <div className="grid gap-2">
                            <Label htmlFor="carousel-subtitle">Subtitle</Label>
                            <Input
                              id="carousel-subtitle"
                              value={carousel.subtitle || ""}
                              onChange={(event) =>
                                setCarousel({
                                  ...carousel,
                                  subtitle: event.target.value
                                })
                              }
                              disabled={isPublished}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <Label>Slides ({carousel.slides.length})</Label>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setCarousel({
                                ...carousel,
                                slides: [
                                  ...carousel.slides,
                                  { heading: "", body: "" }
                                ]
                              })
                            }
                            disabled={isPublished}
                          >
                            <Plus className="size-3.5" aria-hidden /> Add Slide
                          </Button>
                        </div>

                        {carousel.slides.map((slide, index) => (
                          <div
                            key={index}
                            className="flex flex-col gap-2 rounded-lg border p-3"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                Slide {index + 1}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() =>
                                  setCarousel({
                                    ...carousel,
                                    slides: carousel.slides.filter(
                                      (_, slideIndex) => slideIndex !== index
                                    )
                                  })
                                }
                                disabled={isPublished}
                                aria-label="Remove slide"
                              >
                                <Trash className="size-3.5" />
                              </Button>
                            </div>
                            <Input
                              value={slide.heading}
                              onChange={(event) =>
                                updateSlide(index, "heading", event.target.value)
                              }
                              aria-label={`Slide ${index + 1} heading`}
                              placeholder="Slide heading"
                              disabled={isPublished}
                            />
                            <Textarea
                              rows={2}
                              value={slide.body}
                              onChange={(event) =>
                                updateSlide(index, "body", event.target.value)
                              }
                              aria-label={`Slide ${index + 1} body`}
                              placeholder="2-3 short sentences"
                              disabled={isPublished}
                            />
                          </div>
                        ))}

                        <div className="grid gap-2">
                          <Label htmlFor="carousel-cta">Closing CTA</Label>
                          <Input
                            id="carousel-cta"
                            value={carousel.cta || ""}
                            onChange={(event) =>
                              setCarousel({
                                ...carousel,
                                cta: event.target.value
                              })
                            }
                            disabled={isPublished}
                            placeholder="Follow for more build notes."
                          />
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={rebuildCarousel}
                            disabled={busy !== null || isPublished}
                          >
                            {busy === "carousel" ? (
                              <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
                            ) : (
                              <RefreshCw className="size-3.5" />
                            )}
                            Save & Rebuild PDF
                          </Button>
                          <a
                            href={`/api/drafts/${id}/carousel`}
                            target="_blank"
                            rel="noreferrer"
                            className={cn(
                              buttonVariants({ variant: "outline", size: "sm" })
                            )}
                          >
                            <FileText className="size-3.5" /> Open PDF
                          </a>
                          <a
                            href={`/api/drafts/${id}/carousel/images`}
                            download
                            className={cn(
                              buttonVariants({ variant: "outline", size: "sm" })
                            )}
                          >
                            <Images className="size-3.5" /> Images (.zip)
                          </a>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          The zip contains 1080 x 1080 PNGs named 01.png,
                          02.png, and so on, in PDF order.
                        </p>
                      </>
                    ) : (
                      <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-muted-foreground">
                          No carousel yet. Generate one from the current post.
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={generateCarousel}
                          disabled={busy !== null || isPublished}
                        >
                          {busy === "carousel" ? (
                            <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
                          ) : (
                            <WandSparkles className="size-3.5" />
                          )}
                          Generate Carousel
                        </Button>
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="w-fit"
                disabled={busy !== null || isPublished}
              >
                <Trash className="size-3.5" aria-hidden /> Discard Draft
              </Button>
            }
            title="Discard this draft?"
            description="This removes the draft from your local queue. Published posts are not affected."
            confirmLabel="Discard Draft"
            destructive
            onConfirm={discard}
          />
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Why this angle</CardTitle>
              <CardDescription>
                The writer&apos;s reasoning, kept for your review.
              </CardDescription>
              <CardAction>
                <Sparkles className="size-4 text-muted-foreground" />
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="font-serif text-base leading-snug">
                {draft.angle || "No angle recorded."}
              </p>
              {draft.reasoning ? (
                <p className="text-sm leading-6 text-muted-foreground">
                  {draft.reasoning}
                </p>
              ) : null}
              <Separator />
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-3 border-b py-2 text-sm">
                  <span className="text-muted-foreground">Created</span>
                  <span>{dateTime(draft.created_at)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-b py-2 text-sm">
                  <span className="text-muted-foreground">Sources</span>
                  <span>
                    {draft.sourceSessions.length} sessions ·{" "}
                    {draft.sourceRepos.length} repos
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-muted-foreground">Model</span>
                  <span
                    className="max-w-[60%] truncate text-right text-xs"
                    title={draft.model || ""}
                  >
                    {draft.model}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Regenerate</CardTitle>
              <CardDescription>
                Reuses the saved context, so it does not re-read sessions.
              </CardDescription>
              <CardAction>
                <WandSparkles className="size-4 text-muted-foreground" />
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="grid gap-2">
                <Label htmlFor="compose-post-length">Post size</Label>
                <Select
                  value={postLength}
                  onValueChange={(value) => {
                    if (value) setPostLength(value as PostLength);
                  }}
                >
                  <SelectTrigger id="compose-post-length" className="w-full">
                    <SelectValue placeholder="Select size">
                      {(value) =>
                        value === "brief"
                          ? "Under 280 · no hashtags"
                          : value === "short"
                            ? "Short · 600-900"
                            : value === "medium"
                              ? "Medium · 900-1300"
                              : value === "long"
                                ? "Long · 1300-1800"
                                : "Select size"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="brief">Under 280 · no hashtags</SelectItem>
                    <SelectItem value="short">Short · 600-900</SelectItem>
                    <SelectItem value="medium">Medium · 900-1300</SelectItem>
                    <SelectItem value="long">Long · 1300-1800</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Used when you regenerate the draft.
                </p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="compose-carousel-pages">Carousel pages</Label>
                <Select
                  value={String(carouselPages)}
                  onValueChange={(value) => {
                    if (value) setCarouselPages(Number(value));
                  }}
                >
                  <SelectTrigger id="compose-carousel-pages" className="w-full">
                    <SelectValue placeholder="Pages">
                      {(value) => `${value || carouselPages} pages`}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {[2, 4, 6, 8, 10].map((pages) => (
                      <SelectItem key={pages} value={String(pages)}>
                        {pages} pages
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Cover and closing included. Applied when you regenerate with a
                  carousel.
                </p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="regenerate-instructions">
                  Instructions (optional)
                </Label>
                <Textarea
                  id="regenerate-instructions"
                  name="regenerateInstructions"
                  rows={3}
                  autoComplete="off"
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  placeholder="Try a more technical angle, focus on the tradeoff, shorten it…"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={regenerate}
                disabled={busy !== null || isPublished}
              >
                {busy === "regenerate" ? (
                  <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="size-3.5" />
                )}
                Regenerate
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sources</CardTitle>
              <CardDescription>
                Exactly what the writer saw. Everything stays local.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-col">
                {draft.sourceSessions.length ? (
                  draft.sourceSessions.map((session) => (
                    <div
                      key={session.id}
                      className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-b-0"
                    >
                      <span
                        className="max-w-[72%] truncate text-muted-foreground"
                        title={session.title}
                      >
                        {session.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {session.messageCount ?? "?"} msgs
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No sessions recorded.
                  </p>
                )}
              </div>

              <div className="flex flex-col">
                {draft.sourceRepos.length ? (
                  draft.sourceRepos.map((repo) => (
                    <div
                      key={repo.path}
                      className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-b-0"
                    >
                      <span className="text-muted-foreground">
                        {repo.owner && repo.repo ? (
                          <a
                            href={`https://github.com/${repo.owner}/${repo.repo}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary hover:underline"
                          >
                            {repo.owner}/{repo.repo}
                          </a>
                        ) : (
                          repo.name
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {repo.commitCount || 0} commits
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No GitHub repos detected.
                  </p>
                )}
              </div>

              {draft.commits.length ? (
                <details className="rounded-lg border bg-muted/40 p-3 text-xs">
                  <summary className="cursor-pointer font-medium">
                    Commits ({draft.commits.length})
                  </summary>
                  <div className="mt-2 flex flex-col gap-1">
                    {draft.commits.slice(0, 25).map((commit) => (
                      <div key={`${commit.repo}-${commit.sha}`}>
                        <span className="text-muted-foreground">
                          {commit.sha}
                        </span>{" "}
                        {commit.message}
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}

              {draft.context_text ? (
                <details className="rounded-lg border bg-muted/40 p-3 text-xs">
                  <summary className="cursor-pointer font-medium">
                    Full context sent to the writer
                  </summary>
                  <pre className="mt-2 max-h-72 overflow-auto text-xs whitespace-pre-wrap break-words text-muted-foreground">
                    {draft.context_text}
                  </pre>
                </details>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
