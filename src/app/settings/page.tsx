"use client";

import {
  Clock,
  Code,
  Copy,
  FileText,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Save,
  Share2,
  Sparkles,
  WandSparkles
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  Alert,
  AlertDescription,
  AlertTitle
} from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ThemePicker } from "@/components/ThemePicker";
import { apiGet, apiSend } from "@/lib/client-api";
import type { AppSettings } from "@/lib/types";
import { dateTime } from "@/lib/ui-format";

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
  deps: { gh: boolean; ghLogin: string | null; models: string[]; opencode: boolean };
  nextRun: { ms: number; label: string };
  redirectUri?: string;
}

const VOICES: Array<{ value: AppSettings["voice"]; label: string }> = [
  { value: "builder", label: "Builder in public (recommended)" },
  { value: "technical", label: "Technical deep-dive" },
  { value: "career", label: "Career & opportunity focused" },
  { value: "balanced", label: "Balanced mix" }
];

function initials(name: string | null | undefined): string {
  if (!name) return "S";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function SettingsPage() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [form, setForm] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const load = async () => {
    try {
      const [statusData, modelData] = await Promise.all([
        apiGet<StatusResponse>("/api/status"),
        apiGet<{ models: string[] }>("/api/models")
      ]);
      setStatus(statusData);
      setModels(modelData.models);
      setForm(statusData.settings);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected")) {
      toast.success("LinkedIn connected. You can publish now.");
    }
    const error = params.get("error");
    if (error) toast.error(error);
  }, []);

  const patch = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const result = await apiSend<{ settings: AppSettings }>(
        "/api/settings",
        "PATCH",
        form
      );
      setForm(result.settings);
      toast.success("Desk settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    setDisconnecting(true);
    try {
      await apiSend("/api/linkedin/disconnect", "POST");
      await load();
      toast.success("LinkedIn disconnected.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDisconnecting(false);
    }
  };

  const copyRedirect = async () => {
    const value =
      status?.redirectUri || "http://localhost:3210/api/linkedin/callback";
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Redirect URI copied. Add it to the Auth tab.");
    } catch {
      toast.error("Could not copy. Select the URL manually.");
    }
  };

  if (loading || !form) {
    return (
      <div>
        <div className="mb-6">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Configuration
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">
            Desk Settings
          </h1>
        </div>
        <Card>
          <CardContent className="flex items-center gap-3 py-6">
            <LoaderCircle
              className="size-5 motion-safe:animate-spin text-muted-foreground"
              aria-hidden
            />
            <div>
              <p className="text-sm font-medium">Reading local config…</p>
              <p className="text-xs text-muted-foreground">
                Opening the desk settings and models.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const connection = status?.connection;
  const allModels = [...new Set([...models, form.model])].sort();

  return (
    <div>
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Configuration
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">
            Desk Settings
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Tune the writer, connect LinkedIn, and set the daily schedule.
            Everything is stored locally.
          </p>
        </div>
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Save className="size-3.5" />
          )}
          Save Changes
        </Button>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>LinkedIn Account</CardTitle>
            <CardDescription>
              Authorizes posting with <code className="text-xs">w_member_social</code>{" "}
              and profile access through OpenID.
            </CardDescription>
            <CardAction>
              <Badge variant={connection?.connected ? "secondary" : "outline"}>
                {connection?.connected ? "connected" : "not connected"}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {connection?.connected ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <Avatar size="lg">
                    {connection.memberPicture ? (
                      <AvatarImage
                        src={connection.memberPicture}
                        alt={connection.memberName || "LinkedIn profile"}
                      />
                    ) : null}
                    <AvatarFallback>{initials(connection.memberName)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-serif text-xl leading-tight">
                      {connection.memberName || "LinkedIn member"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {connection.memberUrn || "—"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Token expires{" "}
                      {connection.expiresAt
                        ? dateTime(connection.expiresAt)
                        : "—"}
                      {connection.hasRefreshToken
                        ? " · refresh enabled"
                        : " · no refresh token"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      window.location.href = "/api/linkedin/auth";
                    }}
                  >
                    <RefreshCw className="size-3.5" aria-hidden /> Reconnect
                  </Button>
                  <ConfirmDialog
                    trigger={
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={disconnecting}
                      >
                        {disconnecting ? (
                          <LoaderCircle
                            className="size-3.5 motion-safe:animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <LogOut className="size-3.5" aria-hidden />
                        )}
                        Disconnect
                      </Button>
                    }
                    title="Disconnect LinkedIn?"
                    description="Shipnote will forget the stored token. You can reconnect at any time."
                    confirmLabel="Disconnect"
                    destructive
                    onConfirm={disconnect}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-xl text-sm text-muted-foreground">
                  Connect once to approve posting. The callback must match the
                  redirect URL registered in your LinkedIn app.
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    window.location.href = "/api/linkedin/auth";
                  }}
                  disabled={!status?.configured}
                >
                  <Share2 className="size-3.5" /> Connect LinkedIn
                </Button>
              </div>
            )}

            <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
              <code className="break-all text-xs text-muted-foreground">
                {status?.redirectUri ||
                  "http://localhost:3210/api/linkedin/callback"}
              </code>
              <Button variant="outline" size="sm" onClick={copyRedirect}>
                <Copy className="size-3.5" aria-hidden /> Copy URL
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              First-comment links need{" "}
              <code className="text-xs">w_member_social_feed</code>. Without it,
              the source link is appended to the post body instead.
            </p>

            {!status?.configured ? (
              <Alert variant="destructive">
                <FileText />
                <AlertTitle>Credentials are missing</AlertTitle>
                <AlertDescription>
                  Add <code className="text-xs">LINKEDIN_CLIENT_ID</code> and{" "}
                  <code className="text-xs">LINKEDIN_CLIENT_SECRET</code> to{" "}
                  <code className="text-xs">.env.local</code> and restart the dev
                  server.
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Writer</CardTitle>
            <CardDescription>
              The model and voice behind every draft. Reuses your OpenCode
              provider, so there is no extra API key.
            </CardDescription>
            <CardAction>
              <Sparkles className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="model">Model</Label>
                <Select
                  value={form.model}
                  onValueChange={(value) => {
                    if (value) patch("model", value);
                  }}
                >
                  <SelectTrigger id="model" className="w-full">
                    <SelectValue placeholder="Select a model">
                      {(value) =>
                        value ? String(value) : "Select a model"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {allModels.map((model) => (
                      <SelectItem key={model} value={model}>
                        {model}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Any model available in <code className="text-xs">opencode models</code>.
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="voice">Voice</Label>
                <Select
                  value={form.voice}
                  onValueChange={(value) => {
                    if (value) patch("voice", value as AppSettings["voice"]);
                  }}
                >
                  <SelectTrigger id="voice" className="w-full">
                    <SelectValue placeholder="Select a voice">
                      {(value) =>
                        VOICES.find((voice) => voice.value === value)?.label ||
                        "Select a voice"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {VOICES.map((voice) => (
                      <SelectItem key={voice.value} value={voice.value}>
                        {voice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="audience">Audience</Label>
                <Input
                  id="audience"
                  name="audience"
                  autoComplete="off"
                  value={form.audience}
                  onChange={(event) => patch("audience", event.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="hashtags">Hashtags per post</Label>
                <Input
                  id="hashtags"
                  name="hashtagCount"
                  type="number"
                  inputMode="numeric"
                  autoComplete="off"
                  min={0}
                  max={10}
                  value={form.hashtagCount}
                  onChange={(event) =>
                    patch("hashtagCount", Number(event.target.value))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  0–10. Fewer is usually better.
                </p>
              </div>
            </div>

            <div className="grid max-w-xs gap-2">
              <Label htmlFor="post-length">Post length</Label>
              <Select
                value={form.postLength}
                onValueChange={(value) => {
                  if (value) {
                    patch("postLength", value as AppSettings["postLength"]);
                  }
                }}
              >
                <SelectTrigger id="post-length" className="w-full">
                  <SelectValue placeholder="Select length">
                    {(value) =>
                      value === "brief"
                        ? "Under 280 characters"
                        : value === "short"
                          ? "Short (600-900)"
                          : value === "medium"
                            ? "Medium (900-1300)"
                            : value === "long"
                              ? "Long (1300-1800)"
                              : "Select length"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="brief">Under 280 characters</SelectItem>
                  <SelectItem value="short">Short (600-900)</SelectItem>
                  <SelectItem value="medium">Medium (900-1300)</SelectItem>
                  <SelectItem value="long">Long (1300-1800)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Target size for the post body. You can override it when you
                generate a draft. Brief posts skip hashtags so the post stays
                under 280 characters.
              </p>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="persona">Persona / background</Label>
              <Textarea
                id="persona"
                name="persona"
                rows={3}
                autoComplete="off"
                value={form.persona}
                onChange={(event) => patch("persona", event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Used as context for the writer. Keep it short and honest.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="context">Max context characters</Label>
                <Input
                  id="context"
                  name="maxContextChars"
                  type="number"
                  inputMode="numeric"
                  autoComplete="off"
                  min={4000}
                  max={200000}
                  step={1000}
                  value={form.maxContextChars}
                  onChange={(event) =>
                    patch("maxContextChars", Number(event.target.value))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Higher means more session detail and more tokens. 24k is a good
                  default.
                </p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="version">LinkedIn API version</Label>
                <Input
                  id="version"
                  name="linkedinVersion"
                  autoComplete="off"
                  spellCheck={false}
                  value={form.linkedinVersion}
                  onChange={(event) =>
                    patch("linkedinVersion", event.target.value)
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Header value, YYYYMM.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="auto-carousel">
                    Generate a PDF carousel when it fits
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    The writer will add slides if the work has a step-by-step story.
                  </p>
                </div>
                <Switch
                  id="auto-carousel"
                  checked={form.autoCarousel}
                  onCheckedChange={(checked) =>
                    patch("autoCarousel", checked)
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="repo-names">Mention repo names in drafts</Label>
                  <p className="text-xs text-muted-foreground">
                    Uses the project name when it helps the story.
                  </p>
                </div>
                <Switch
                  id="repo-names"
                  checked={form.includeRepoNames}
                  onCheckedChange={(checked) =>
                    patch("includeRepoNames", checked)
                  }
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Carousel</CardTitle>
            <CardDescription>
              Pick the default look for generated PDFs. You can change it per
              draft in the composer.
            </CardDescription>
            <CardAction>
              <FileText className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <ThemePicker
              value={form.carouselTheme}
              onChange={(themeId) => patch("carouselTheme", themeId)}
            />
            <div className="mt-4 grid max-w-xs gap-2">
              <Label htmlFor="carousel-pages">Pages per carousel</Label>
              <Select
                value={String(form.carouselPages)}
                onValueChange={(value) => {
                  if (value) patch("carouselPages", Number(value));
                }}
              >
                <SelectTrigger id="carousel-pages" className="w-full">
                  <SelectValue placeholder="Pages">
                    {(value) => `${value || form.carouselPages} pages`}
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
                Includes the cover and closing card. You can override it when
                you generate a draft.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Schedule & Links</CardTitle>
            <CardDescription>
              Shipnote prepares a draft on weekdays, then waits for you.
            </CardDescription>
            <CardAction>
              <Clock className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="draft-time">Draft time</Label>
                <Input
                  id="draft-time"
                  name="draftTime"
                  type="time"
                  value={form.draftTime}
                  onChange={(event) => patch("draftTime", event.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="timezone">Timezone</Label>
                <Input
                  id="timezone"
                  name="timezone"
                  autoComplete="off"
                  value={form.timezone}
                  onChange={(event) => patch("timezone", event.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cadence">Cadence</Label>
                <Select
                  value={form.cadence}
                  onValueChange={(value) => {
                    if (value) patch("cadence", value as AppSettings["cadence"]);
                  }}
                >
                  <SelectTrigger id="cadence" className="w-full">
                    <SelectValue placeholder="Select cadence">
                      {(value) =>
                        value === "daily"
                          ? "Every day"
                          : value === "weekdays"
                            ? "Weekdays"
                            : "Select cadence"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weekdays">Weekdays</SelectItem>
                    <SelectItem value="daily">Every day</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="link-mode">Source link placement</Label>
                <Select
                  value={form.linkMode}
                  onValueChange={(value) => {
                    if (value) patch("linkMode", value as AppSettings["linkMode"]);
                  }}
                >
                  <SelectTrigger id="link-mode" className="w-full">
                    <SelectValue placeholder="Select link mode">
                      {(value) =>
                        value === "first_comment"
                          ? "First comment"
                          : value === "body"
                            ? "In the post body"
                            : value === "none"
                              ? "No links"
                              : "Select link mode"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="first_comment">First comment</SelectItem>
                    <SelectItem value="body">In the post body</SelectItem>
                    <SelectItem value="none">No links</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  LinkedIn reach is usually better with the link in the first
                  comment.
                </p>
              </div>
              <div className="grid gap-2">
                <Label>Next scheduled run</Label>
                <div className="flex h-8 items-center gap-2 rounded-lg border bg-muted/40 px-2.5 text-sm">
                  <Clock className="size-3.5 text-muted-foreground" />
                  {status?.nextRun.label || "—"}
                </div>
              </div>
            </div>

            <Alert>
              <WandSparkles />
              <AlertTitle>Run it on a schedule</AlertTitle>
              <AlertDescription>
                Install the macOS scheduler with{" "}
                <code className="text-xs">npm run scheduler:install</code> and
                remove it with{" "}
                <code className="text-xs">npm run scheduler:uninstall</code>. It
                uses launchd, so it runs even when the dashboard is closed.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Environment</CardTitle>
            <CardDescription>What this desk can reach.</CardDescription>
            <CardAction>
              <Code className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col">
            <div className="flex items-center justify-between border-b py-2 text-sm">
              <span className="text-muted-foreground">GitHub CLI</span>
              <Badge variant={status?.deps.gh ? "secondary" : "outline"}>
                {status?.deps.gh
                  ? status.deps.ghLogin
                    ? `@${status.deps.ghLogin}`
                    : "available"
                  : "missing"}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b py-2 text-sm">
              <span className="text-muted-foreground">OpenCode</span>
              <Badge variant={status?.deps.opencode ? "secondary" : "outline"}>
                {status?.deps.opencode ? "available" : "missing"}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b py-2 text-sm">
              <span className="text-muted-foreground">Models detected</span>
              <span>{status?.deps.models.length || 0}</span>
            </div>
            <div className="flex items-start justify-between gap-4 py-2 text-sm">
              <span className="text-muted-foreground">Token scope</span>
              <span className="break-all text-right text-xs text-muted-foreground">
                {connection?.scope || "—"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
