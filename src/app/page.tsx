"use client";

import {
  ChevronRight,
  Clock,
  Database,
  ExternalLink,
  Info,
  LoaderCircle,
  PenLine,
  RefreshCw,
  Sparkles,
  Trash
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiSend } from "@/lib/client-api";
import type { AppSettings, ParsedDraft, PostLength } from "@/lib/types";
import { cn } from "@/lib/utils";
import { relativeTime, shortDate } from "@/lib/ui-format";

type PublicDraft = Omit<ParsedDraft, "context_text">;

interface StatusResponse {
  configured: boolean;
  connected: boolean;
  connection: {
    connected: boolean;
    memberName?: string | null;
    memberUrn?: string | null;
    memberPicture?: string | null;
    expiresAt?: number;
    expired?: boolean;
    hasRefreshToken?: boolean;
    scope?: string | null;
  };
  settings: AppSettings;
  stats: {
    pending: number;
    counts: Record<string, number>;
    publishedPosts: number;
    lastPublishedAt: number | null;
  };
  pendingDraft: PublicDraft | null;
  selectedSessions: Array<{ id: string; title: string; directory: string }>;
  sessionCount: number;
  sessionsError: string | null;
  deps: { gh: boolean; ghLogin: string | null; models: string[]; opencode: boolean };
  nextRun: { ms: number; label: string };
  serverTime: number;
}

interface HistoryItem {
  id: string;
  urn: string;
  commentary: string;
  kind: string;
  url: string;
  publishedAt: number;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function firstLine(text: string, max = 96): string {
  const line = text.split("\n").find((part) => part.trim()) || "";
  return line.length > max ? `${line.slice(0, max).trimEnd()}…` : line;
}

function bodyAfterFirstLine(text: string): string {
  const lines = text.split("\n");
  const first = lines.findIndex((line) => line.trim());
  if (first === -1) return "";
  return lines
    .slice(first + 1)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPostLength(value: string | null | undefined): value is PostLength {
  return (
    value === "brief" ||
    value === "short" ||
    value === "medium" ||
    value === "long"
  );
}

const LENGTH_OPTIONS: Array<{ value: PostLength; label: string }> = [
  { value: "brief", label: "Under 280 chars" },
  { value: "short", label: "Short · 600-900" },
  { value: "medium", label: "Medium · 900-1300" },
  { value: "long", label: "Long · 1300-1800" }
];

const PAGE_OPTIONS = [2, 4, 6, 8, 10] as const;

const PROMPT_PRESETS = [
  "Focus on the tradeoff",
  "Keep it technical",
  "Lead with the failed attempt",
  "Shorter and punchier"
];

function PromptField({
  value,
  onChange
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="draft-prompt">Optional Instructions</Label>
        <span className="text-xs text-muted-foreground tabular-nums">
          {value.length}/1000
        </span>
      </div>
      <Textarea
        id="draft-prompt"
        name="draft-prompt"
        rows={3}
        maxLength={1000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck
        aria-describedby="draft-prompt-help"
        placeholder="Focus on the tradeoff, keep it technical, mention the failed attempt…"
      />
      <div className="flex flex-wrap gap-1.5">
        {PROMPT_PRESETS.map((preset) => (
          <Button
            key={preset}
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onChange(value.trim() ? `${value.trim()}\n${preset}.` : `${preset}.`)}
          >
            {preset}
          </Button>
        ))}
      </div>
      <p id="draft-prompt-help" className="text-xs text-muted-foreground">
        Applies to the next generate or regenerate. Leave it empty to let the
        writer choose.
      </p>
    </div>
  );
}

function DraftOptions({
  includeCarousel,
  carouselPages,
  postLength,
  onIncludeCarousel,
  onCarouselPages,
  onPostLength
}: {
  includeCarousel: boolean;
  carouselPages: number;
  postLength: PostLength;
  onIncludeCarousel: (value: boolean) => void;
  onCarouselPages: (value: number) => void;
  onPostLength: (value: PostLength) => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="grid gap-2">
        <Label htmlFor="post-length-option">Post size</Label>
        <Select
          value={postLength}
          onValueChange={(value) => {
            if (value) onPostLength(value as PostLength);
          }}
        >
          <SelectTrigger id="post-length-option" className="w-[190px]">
            <SelectValue placeholder="Select size">
              {(value) =>
                LENGTH_OPTIONS.find((option) => option.value === value)?.label ||
                "Select size"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {LENGTH_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {postLength === "brief" ? (
          <p className="text-xs text-muted-foreground">
            Brief posts skip hashtags to stay under 280.
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        {includeCarousel ? (
          <div className="grid gap-2">
            <Label htmlFor="carousel-pages-option">Carousel pages</Label>
            <Select
              value={String(carouselPages)}
              onValueChange={(value) => {
                if (value) onCarouselPages(Number(value));
              }}
            >
              <SelectTrigger id="carousel-pages-option" className="w-[130px]">
                <SelectValue placeholder="Pages">
                  {(value) => `${value || carouselPages} pages`}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PAGE_OPTIONS.map((pages) => (
                  <SelectItem key={pages} value={String(pages)}>
                    {pages} pages
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="flex items-center gap-3 pb-2">
          <Label htmlFor="include-carousel-option">Carousel</Label>
          <Switch
            id="include-carousel-option"
            checked={includeCarousel}
            onCheckedChange={onIncludeCarousel}
          />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [drafts, setDrafts] = useState<PublicDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<null | "generate" | "regenerate" | "discard">(null);
  const [includeCarousel, setIncludeCarousel] = useState<boolean | null>(null);
  const [carouselPages, setCarouselPages] = useState<number | null>(null);
  const [postLength, setPostLength] = useState<PostLength | null>(null);
  const [instructions, setInstructions] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statusData, historyData, draftData] = await Promise.all([
        apiGet<StatusResponse>("/api/status"),
        apiGet<{ history: HistoryItem[] }>("/api/history?limit=5"),
        apiGet<{ drafts: PublicDraft[] }>("/api/drafts?status=draft")
      ]);
      setStatus(statusData);
      setHistory(historyData.history);
      setDrafts(draftData.drafts);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const generate = async () => {
    setBusy("generate");
    try {
      const result = await apiSend<{ draft: PublicDraft }>("/api/drafts", "POST", {
        action: "generate",
        includeCarousel:
          includeCarousel ?? status?.settings.autoCarousel ?? true,
        carouselPages:
          carouselPages ?? status?.settings.carouselPages ?? 8,
        postLength: postLength ?? status?.settings.postLength ?? "medium",
        instructions: instructions.trim() || undefined
      });
      toast.success("Draft ready. Review it before publishing.");
      router.push(`/compose/${result.draft.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      setBusy(null);
    }
  };

  const regenerate = async () => {
    if (!status?.pendingDraft) return;
    const draft = status.pendingDraft;
    setBusy("regenerate");
    try {
      await apiSend(`/api/drafts/${draft.id}/generate`, "POST", {
        includeCarousel: includeCarousel ?? Boolean(draft.carousel),
        carouselPages:
          carouselPages ?? draft.carousel_pages ?? status.settings.carouselPages,
        postLength:
          postLength ??
          (isPostLength(draft.post_length)
            ? draft.post_length
            : status.settings.postLength),
        instructions: instructions.trim() || undefined
      });
      await load();
      toast.success("Draft regenerated with a fresh angle.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const discard = async () => {
    if (!status?.pendingDraft) return;
    setBusy("discard");
    try {
      await apiSend(`/api/drafts/${status.pendingDraft.id}`, "DELETE");
      await load();
      toast.success("Draft discarded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  if (loading && !status) {
    return (
      <div>
        <div className="mb-6">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            The Build Desk
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">
            Reading your desk…
          </h1>
        </div>
        <Card>
          <CardContent className="flex items-center gap-3 py-6">
            <LoaderCircle
              className="size-5 motion-safe:animate-spin text-muted-foreground"
              aria-hidden
            />
            <div>
              <p className="text-sm font-medium">Opening the local session index…</p>
              <p className="text-xs text-muted-foreground">
                This normally takes a second.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const pending = status?.pendingDraft || null;
  const firstName = status?.connection?.memberName?.split(" ")[0] || null;
  const publishedPosts = status?.stats.publishedPosts ?? history.length;
  const selectedCount = status?.selectedSessions.length || 0;
  const modelReady = status?.deps.models.includes(status.settings.model) ?? false;
  const otherDrafts = drafts.filter((draft) => draft.id !== pending?.id);
  const lastPost = status?.stats.lastPublishedAt || null;
  const effectiveIncludeCarousel =
    includeCarousel ??
    (pending
      ? Boolean(pending.carousel)
      : status?.settings.autoCarousel ?? true);
  const pendingLength = pending?.post_length;
  const effectivePostLength =
    postLength ??
    (isPostLength(pendingLength)
      ? pendingLength
      : status?.settings.postLength ?? "medium");
  const effectiveCarouselPages =
    carouselPages ??
    pending?.carousel_pages ??
    status?.settings.carouselPages ??
    8;

  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(new Date());

  return (
    <div>
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {dateLabel} · The Build Desk
          </p>
          <h1 className="mt-2 max-w-3xl font-serif text-3xl tracking-tight text-balance md:text-4xl">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}.
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-pretty text-muted-foreground">
            Your sessions and commits, shaped into one post worth reading. You
            review before anything goes live.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="tabular-nums">
            <Clock className="size-3" aria-hidden /> Next draft{" "}
            {status?.nextRun.label || "not scheduled"}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw
              className={cn("size-3.5", loading && "motion-safe:animate-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        </div>
      </header>

      {!status?.configured ? (
        <Alert variant="destructive" className="mb-4">
          <Info />
          <AlertTitle>LinkedIn credentials are missing</AlertTitle>
          <AlertDescription>
            Add <code className="text-xs">LINKEDIN_CLIENT_ID</code> and{" "}
            <code className="text-xs">LINKEDIN_CLIENT_SECRET</code> to{" "}
            <code className="text-xs">.env.local</code>, then restart the app.
          </AlertDescription>
        </Alert>
      ) : null}

      {status?.configured && !status.connected ? (
        <Alert className="mb-4">
          <Info />
          <AlertTitle>Connect your LinkedIn account</AlertTitle>
          <AlertDescription>
            Authorize once before Shipnote can publish.
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              onClick={() => {
                window.location.href = "/api/linkedin/auth";
              }}
            >
              Connect LinkedIn
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      {status?.sessionsError ? (
        <Alert className="mb-4">
          <Info />
          <AlertTitle>Could not read OpenCode sessions</AlertTitle>
          <AlertDescription>{status.sessionsError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          {
            value: status?.stats.pending ?? "—",
            label: "Drafts waiting",
            hint: "Waiting for your review"
          },
          { value: publishedPosts, label: "Published", hint: "From this app" },
          {
            value: selectedCount > 0 ? selectedCount : "auto",
            label: "Sessions selected",
            hint: `${status?.sessionCount ?? 0} available`
          },
          {
            value: lastPost ? relativeTime(lastPost) : "—",
            label: "Last post",
            hint: lastPost ? shortDate(lastPost) : "Nothing published yet"
          }
        ].map((stat) => (
          <Card key={stat.label} size="sm" className="py-0">
            <CardContent className="flex h-full flex-col justify-between gap-3 p-3">
              <p className="text-xs font-medium text-muted-foreground">
                {stat.label}
              </p>
              <div>
                <p className="font-serif text-2xl leading-none tracking-tight tabular-nums">
                  {stat.value}
                </p>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {stat.hint}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          {busy === "generate" ? (
            <Card role="status" aria-live="polite">
              <CardHeader>
                <CardTitle className="font-serif text-2xl">
                  Reading your sessions and commits…
                </CardTitle>
                <CardDescription>
                  The writer is looking for the honest angle. This usually takes
                  20–60 seconds.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center gap-3 py-2">
                <LoaderCircle
                  className="size-5 motion-safe:animate-spin text-muted-foreground"
                  aria-hidden
                />
                <span className="text-sm text-muted-foreground">
                  Working on today&apos;s draft.
                </span>
              </CardContent>
            </Card>
          ) : pending ? (
            <Card>
              <CardHeader>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Ready for review
                </p>
                <CardTitle className="font-serif text-2xl leading-tight text-balance break-words">
                  {pending.angle || firstLine(pending.commentary, 110)}
                </CardTitle>
                <CardDescription className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge variant="secondary">waiting</Badge>
                  {pending.media_kind !== "none" ? (
                    <Badge variant="outline">{pending.media_kind}</Badge>
                  ) : null}
                  <span>{pending.model}</span>
                  <span aria-hidden>·</span>
                  <span className="tabular-nums">
                    {relativeTime(pending.created_at)}
                  </span>
                  <span aria-hidden>·</span>
                  <span>
                    {pending.sourceSessions.length} session
                    {pending.sourceSessions.length === 1 ? "" : "s"}
                  </span>
                </CardDescription>
                <CardAction>
                  <Badge variant="outline">Today&apos;s draft</Badge>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="whitespace-pre-wrap text-sm leading-6 break-words">
                  {pending.commentary.length > 980
                    ? `${pending.commentary.slice(0, 980).trimEnd()}…`
                    : pending.commentary}
                </div>
                {pending.hashtags.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {pending.hashtags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <PromptField value={instructions} onChange={setInstructions} />
                <DraftOptions
                  includeCarousel={effectiveIncludeCarousel}
                  carouselPages={effectiveCarouselPages}
                  postLength={effectivePostLength}
                  onIncludeCarousel={setIncludeCarousel}
                  onCarouselPages={setCarouselPages}
                  onPostLength={setPostLength}
                />
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/compose/${pending.id}`}
                    className={cn(buttonVariants({ size: "sm" }))}
                  >
                    <PenLine className="size-3.5" aria-hidden /> Review &
                    Publish
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={regenerate}
                    disabled={busy !== null}
                  >
                    <RefreshCw
                      className={cn(
                        "size-3.5",
                        busy === "regenerate" && "motion-safe:animate-spin"
                      )}
                      aria-hidden
                    />
                    Regenerate
                  </Button>
                  <ConfirmDialog
                    trigger={
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={busy !== null}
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
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Start here
                </p>
                <CardTitle className="font-serif text-2xl text-balance">
                  Turn today&apos;s work into a post.
                </CardTitle>
                <CardDescription className="text-pretty">
                  Pick the sessions that contain today&apos;s work, or let
                  Shipnote auto-select your 5 most recent. Add an instruction if
                  you want a specific angle.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-muted-foreground">
                      Selected sessions
                    </p>
                    <Link
                      href="/sessions"
                      className="text-xs font-medium underline-offset-4 hover:underline"
                    >
                      Manage
                    </Link>
                  </div>
                  {status?.selectedSessions.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {status.selectedSessions.slice(0, 5).map((session) => (
                        <Badge key={session.id} variant="secondary">
                          {session.title.slice(0, 38)}
                        </Badge>
                      ))}
                      {status.selectedSessions.length > 5 ? (
                        <Badge variant="outline">
                          +{status.selectedSessions.length - 5} more
                        </Badge>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Auto-select your 5 most recent sessions.
                    </p>
                  )}
                </div>
                <PromptField value={instructions} onChange={setInstructions} />
                <DraftOptions
                  includeCarousel={effectiveIncludeCarousel}
                  carouselPages={effectiveCarouselPages}
                  postLength={effectivePostLength}
                  onIncludeCarousel={setIncludeCarousel}
                  onCarouselPages={setCarouselPages}
                  onPostLength={setPostLength}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={generate}
                    disabled={busy !== null}
                  >
                    <Sparkles className="size-3.5" aria-hidden /> Generate
                    Today&apos;s Draft
                  </Button>
                  <Link
                    href="/sessions"
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  >
                    Choose Sessions <ChevronRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
                {!status?.connected ? (
                  <p className="text-xs text-muted-foreground">
                    Drafting works without a connection. You will need LinkedIn
                    before publishing.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          )}

          {otherDrafts.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Other Drafts</CardTitle>
                <CardDescription>
                  Earlier drafts still waiting for review.
                </CardDescription>
                <CardAction>
                  <Badge variant="secondary">{otherDrafts.length}</Badge>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col divide-y">
                {otherDrafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">
                        {shortDate(draft.created_at)} ·{" "}
                        {relativeTime(draft.created_at)}
                      </p>
                      <p className="mt-1 font-serif text-base leading-snug break-words">
                        {draft.angle || firstLine(draft.commentary)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {draft.commentary}
                      </p>
                    </div>
                    <Link
                      href={`/compose/${draft.id}`}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "sm" })
                      )}
                    >
                      Open Draft
                    </Link>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Recently Published</CardTitle>
              <CardDescription>
                Your last few posts, straight from LinkedIn.
              </CardDescription>
              <CardAction>
                <Link
                  href="/history"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  All Posts <ChevronRight className="size-3.5" aria-hidden />
                </Link>
              </CardAction>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="font-serif text-lg">Nothing published yet</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Your first approved draft will show up here.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col divide-y">
                  {history.map((item) => {
                    const excerpt = bodyAfterFirstLine(item.commentary);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">
                            {shortDate(item.publishedAt)} ·{" "}
                            {relativeTime(item.publishedAt)}
                          </p>
                          <p className="mt-1 font-serif text-base leading-snug break-words">
                            {firstLine(item.commentary)}
                          </p>
                          {excerpt ? (
                            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                              {excerpt}
                            </p>
                          ) : null}
                        </div>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className={cn(
                            buttonVariants({ variant: "outline", size: "sm" })
                          )}
                        >
                          <ExternalLink className="size-3.5" aria-hidden /> Open Post
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Desk Status</CardTitle>
              <CardDescription>What the next draft will use.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col divide-y">
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Sessions</dt>
                  <dd className="text-right tabular-nums">
                    {selectedCount > 0
                      ? `${selectedCount} selected`
                      : "auto-select 5"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">GitHub</dt>
                  <dd className="text-right">
                    {status?.deps.gh
                      ? status.deps.ghLogin
                        ? `@${status.deps.ghLogin}`
                        : "connected"
                      : "not available"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Writer</dt>
                  <dd
                    className="max-w-[14rem] truncate text-right text-xs"
                    title={status?.settings.model}
                  >
                    {status?.settings.model}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Model</dt>
                  <dd>
                    <Badge variant={modelReady ? "secondary" : "outline"}>
                      {modelReady ? "ready" : "check"}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Review</dt>
                  <dd>
                    <Badge variant={pending ? "secondary" : "outline"}>
                      {pending ? "draft waiting" : "queue clear"}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </CardContent>
            <CardContent className="pt-0">
              <Link
                href="/settings"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                Open Settings
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Selected Sessions</CardTitle>
              <CardDescription>Context for the next draft.</CardDescription>
              <CardAction>
                <Link
                  href="/sessions"
                  className="text-xs font-medium underline-offset-4 hover:underline"
                  aria-label="Manage selected sessions"
                >
                  Manage
                </Link>
              </CardAction>
            </CardHeader>
            <CardContent>
              {status?.selectedSessions.length ? (
                <ul className="flex flex-col divide-y">
                  {status.selectedSessions.slice(0, 4).map((session) => (
                    <li key={session.id} className="min-w-0 py-2 first:pt-0 last:pb-0">
                      <p className="truncate text-sm">{session.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {session.directory}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Auto-select your 5 most recent sessions.
                </p>
              )}
              {status?.selectedSessions.length &&
              status.selectedSessions.length > 4 ? (
                <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                  +{status.selectedSessions.length - 4} more
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Schedule</CardTitle>
              <CardDescription>When the desk runs.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col divide-y">
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Next draft</dt>
                  <dd className="text-right tabular-nums">
                    {status?.nextRun.label || "not scheduled"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Cadence</dt>
                  <dd className="text-right capitalize">
                    {status?.settings.cadence || "weekdays"} ·{" "}
                    {status?.settings.draftTime || "09:30"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Data</dt>
                  <dd className="flex items-center gap-1.5 text-right">
                    <Database className="size-3" aria-hidden /> local only
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
