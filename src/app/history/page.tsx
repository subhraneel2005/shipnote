"use client";

import {
  ExternalLink,
  LoaderCircle,
  PenLine,
  RefreshCw,
  Trash,
  X
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiSend } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { relativeTime, shortDate } from "@/lib/ui-format";

interface HistoryItem {
  id: string;
  urn: string;
  commentary: string;
  kind: string;
  url: string;
  publishedAt: number;
}

function firstLine(text: string, max = 100): string {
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

export default function HistoryPage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const result = await apiGet<{ history: HistoryItem[] }>("/api/history");
      setHistory(result.history);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const startEdit = (item: HistoryItem) => {
    setEditing(item.id);
    setDraft(item.commentary);
  };

  const saveEdit = async (item: HistoryItem) => {
    setBusy(item.id);
    try {
      await apiSend(`/api/history/${item.id}`, "PATCH", { commentary: draft });
      setHistory((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, commentary: draft } : entry
        )
      );
      setEditing(null);
      toast.success("Post updated on LinkedIn.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: HistoryItem) => {
    setBusy(item.id);
    try {
      await apiSend(`/api/history/${item.id}`, "DELETE");
      setHistory((current) => current.filter((entry) => entry.id !== item.id));
      toast.success("Post deleted from LinkedIn.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Published · Archive
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">History</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Everything Shipnote has published. Edit the commentary or remove a
            post. Changes go straight to LinkedIn.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw
            className={cn("size-3.5", loading && "motion-safe:animate-spin")}
            aria-hidden
          />
          Refresh
        </Button>
      </header>

      {loading ? (
        <Card>
          <CardContent className="flex items-center gap-3 py-6">
            <LoaderCircle
              className="size-5 motion-safe:animate-spin text-muted-foreground"
              aria-hidden
            />
            <div>
              <p className="text-sm font-medium">Reading the archive…</p>
              <p className="text-xs text-muted-foreground">
                Loading your local post log.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : history.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="font-serif text-lg">No Published Posts Yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Approve a draft and it will appear here with a link to LinkedIn.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <CardContent className="divide-y p-0">
            {history.map((item) => {
              const excerpt = bodyAfterFirstLine(item.commentary);
              return (
                <div key={item.id} className="flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{item.kind}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {shortDate(item.publishedAt)} ·{" "}
                      {relativeTime(item.publishedAt)}
                    </span>
                    <div className="ml-auto flex flex-wrap gap-2">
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
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => startEdit(item)}
                        disabled={editing === item.id}
                      >
                        <PenLine className="size-3.5" aria-hidden /> Edit Post
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={busy === item.id}
                          >
                            {busy === item.id ? (
                              <LoaderCircle
                                className="size-3.5 motion-safe:animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <Trash className="size-3.5" aria-hidden />
                            )}
                            Delete
                          </Button>
                        }
                        title="Delete this post?"
                        description="This removes the post from LinkedIn and cannot be undone."
                        confirmLabel="Delete Post"
                        destructive
                        onConfirm={() => remove(item)}
                      />
                    </div>
                  </div>

                  {editing === item.id ? (
                    <div className="flex flex-col gap-2">
                      <Textarea
                        rows={7}
                        name="postCommentary"
                        aria-label="Post commentary"
                        autoComplete="off"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          {draft.length} / 3000
                        </span>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditing(null)}
                          >
                            <X className="size-3.5" /> Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => saveEdit(item)}
                            disabled={busy === item.id}
                          >
                            {busy === item.id ? (
                              <LoaderCircle className="size-3.5 animate-spin" />
                            ) : null}
                            Save Changes
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="font-serif text-lg leading-snug">
                        {firstLine(item.commentary)}
                      </p>
                      {excerpt ? (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {excerpt}
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
