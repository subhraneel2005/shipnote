"use client";

import {
  Check,
  LoaderCircle,
  MessagesSquare,
  Save,
  Search,
  Sparkles
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { apiGet, apiSend } from "@/lib/client-api";
import type { RepoInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { basename, compact, relativeTime } from "@/lib/ui-format";

interface SessionItem {
  id: string;
  title: string;
  directory: string;
  projectId: string;
  worktree: string;
  timeCreated: number;
  timeUpdated: number;
  cost: number;
  tokensInput: number;
  tokensOutput: number;
  repo: RepoInfo | null;
}

interface SessionsResponse {
  sessions: SessionItem[];
  selected: Array<{ id: string; title: string; directory: string }>;
}

interface ProjectGroup {
  key: string;
  label: string;
  repo: RepoInfo | null;
  sessions: SessionItem[];
}

export default function SessionsPage() {
  const [data, setData] = useState<SessionsResponse | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [activeProject, setActiveProject] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    apiGet<SessionsResponse>("/api/sessions?limit=250")
      .then((result) => {
        if (!alive) return;
        setData(result);
        setSelected(new Set(result.selected.map((session) => session.id)));
      })
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : String(error))
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const projects = useMemo<ProjectGroup[]>(() => {
    if (!data) return [];
    const map = new Map<string, ProjectGroup>();
    for (const session of data.sessions) {
      const key = session.worktree || session.directory;
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: session.repo?.name || basename(key),
          repo: session.repo,
          sessions: []
        });
      }
      map.get(key)!.sessions.push(session);
    }
    return [...map.values()].sort(
      (a, b) =>
        Math.max(...b.sessions.map((session) => session.timeUpdated)) -
        Math.max(...a.sessions.map((session) => session.timeUpdated))
    );
  }, [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const query = search.trim().toLowerCase();
    if (!query) return data.sessions;
    return data.sessions.filter(
      (session) =>
        session.title.toLowerCase().includes(query) ||
        session.directory.toLowerCase().includes(query) ||
        (session.repo?.name || "").toLowerCase().includes(query)
    );
  }, [data, search]);

  const activeSessions = useMemo(
    () =>
      activeProject === "all"
        ? filtered
        : filtered.filter(
            (session) =>
              (session.worktree || session.directory) === activeProject
          ),
    [filtered, activeProject]
  );

  const active = projects.find((project) => project.key === activeProject);
  const projectLabel = (key: string) =>
    key === "all"
      ? "All projects"
      : projects.find((project) => project.key === key)?.label || "Project";

  const selectedInProject = (project: ProjectGroup) =>
    project.sessions.filter((session) => selected.has(session.id)).length;

  const allInProject = (project: ProjectGroup) =>
    project.sessions.length > 0 &&
    selectedInProject(project) === project.sessions.length;

  const visibleSelected = activeSessions.filter((session) =>
    selected.has(session.id)
  ).length;
  const allVisible =
    activeSessions.length > 0 && visibleSelected === activeSessions.length;

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleProject = (project: ProjectGroup) => {
    const ids = project.sessions.map((session) => session.id);
    const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const toggleVisible = () => {
    const ids = activeSessions.map((session) => session.id);
    const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const selectRecent = () => {
    if (!data) return;
    setSelected(new Set(data.sessions.slice(0, 5).map((session) => session.id)));
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiSend("/api/sessions/select", "POST", {
        sessionIds: [...selected]
      });
      toast.success(
        `Saved ${selected.size} session${selected.size === 1 ? "" : "s"} for the next draft.`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Context · Source index
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-tight">Sessions</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Pick a project first, then choose the sessions inside it. Fewer,
            sharper sessions make a better post and a cheaper draft.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            <Check className="size-3" aria-hidden /> {selected.size} selected
          </Badge>
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? (
              <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
            ) : (
              <Save className="size-3.5" aria-hidden />
            )}
            Save Selection
          </Button>
        </div>
      </header>

      <Card className="mb-4">
        <CardContent className="flex flex-col gap-3 pt-4 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              name="sessionSearch"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search by title, project, or path…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search sessions"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={selectRecent}>
              <Sparkles className="size-3.5" aria-hidden /> Select Recent 5
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelected(new Set())}
            >
              Clear
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="flex items-center gap-3 py-6">
            <LoaderCircle
              className="size-5 motion-safe:animate-spin text-muted-foreground"
              aria-hidden
            />
            <div>
              <p className="text-sm font-medium">Reading the local session index…</p>
              <p className="text-xs text-muted-foreground">
                This opens your OpenCode database.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : !data || data.sessions.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="font-serif text-lg">No Sessions Found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try a different search, or start a session in OpenCode first.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-2 flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-1">
              <MessagesSquare className="size-3.5" /> Showing {filtered.length}{" "}
              of {data.sessions.length} sessions across {projects.length} projects
            </span>
            <span>Stored locally, never sent anywhere.</span>
          </div>

          <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
            <Card className="hidden lg:block">
              <CardHeader>
                <CardTitle>Projects</CardTitle>
                <CardDescription>
                  Pick a project, then choose its sessions.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-[560px] overflow-y-auto overscroll-contain p-0">
                <button
                  type="button"
                  onClick={() => setActiveProject("all")}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm hover:bg-accent/50",
                    activeProject === "all" && "bg-accent/50"
                  )}
                >
                  <span>All projects</span>
                  <Badge variant="secondary">{data.sessions.length}</Badge>
                </button>
                {projects.map((project) => (
                  <div
                    key={project.key}
                    className={cn(
                      "flex items-center gap-2 border-b px-3 py-2",
                      activeProject === project.key && "bg-accent/50"
                    )}
                  >
                    <Checkbox
                      checked={allInProject(project)}
                      onCheckedChange={() => toggleProject(project)}
                      aria-label={`Select all sessions in ${project.label}`}
                    />
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => setActiveProject(project.key)}
                    >
                      <p className="truncate text-sm font-medium">
                        {project.label}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {project.repo?.owner && project.repo.repo
                          ? `${project.repo.owner}/${project.repo.repo}`
                          : "local"}
                      </p>
                    </button>
                    <Badge variant="secondary">
                      {selectedInProject(project)}/{project.sessions.length}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="flex min-w-0 flex-col gap-4">
              <div className="lg:hidden">
                <Select
                  value={activeProject}
                  onValueChange={(value) => {
                    if (value) setActiveProject(value);
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Project">
                    <SelectValue placeholder="Select a project">
                      {(value) => projectLabel(value || "all")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      All projects ({data.sessions.length})
                    </SelectItem>
                    {projects.map((project) => (
                      <SelectItem key={project.key} value={project.key}>
                        {project.label} ({project.sessions.length})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Card className="min-w-0 gap-0 py-0">
                <CardHeader className="border-b">
                  <CardTitle>
                    {activeProject === "all"
                      ? "All Sessions"
                      : active?.label || "Sessions"}
                  </CardTitle>
                  <CardDescription>
                    {activeSessions.length} sessions in this view ·{" "}
                    {visibleSelected} selected
                    {active?.repo?.owner && active.repo.repo
                      ? ` · ${active.repo.owner}/${active.repo.repo}`
                      : ""}
                  </CardDescription>
                  <CardAction>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={toggleVisible}
                    >
                      {allVisible
                        ? "Clear Visible"
                        : activeProject === "all"
                          ? "Select Visible"
                          : "Select Project"}
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent className="p-0">
                  {activeSessions.length === 0 ? (
                    <div className="px-4 py-8 text-center">
                      <p className="font-serif text-base">No Sessions Here</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Try another project or clear the search.
                      </p>
                    </div>
                  ) : (
                    activeSessions.map((session) => {
                      const isSelected = selected.has(session.id);
                      return (
                        <button
                          key={session.id}
                          type="button"
                          onClick={() => toggle(session.id)}
                          aria-pressed={isSelected}
                          aria-label={`${isSelected ? "Deselect" : "Select"} ${session.title}`}
                          className={cn(
                            "flex w-full cursor-pointer items-start gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent/50 [contain-intrinsic-size:auto_84px] [content-visibility:auto]",
                            isSelected && "bg-accent/50"
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-input"
                            )}
                          >
                            {isSelected ? <Check className="size-3" /> : null}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium break-words">
                              {session.title}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs break-all text-muted-foreground">
                              <span className="tabular-nums">
                                {relativeTime(session.timeUpdated)}
                              </span>
                              <span aria-hidden>·</span>
                              <span>
                                {compact(
                                  session.tokensInput + session.tokensOutput
                                )}{" "}
                                tokens
                              </span>
                              <span aria-hidden>·</span>
                              <span>{session.id.slice(0, 14)}…</span>
                              <span aria-hidden>·</span>
                              <span className="min-w-0 break-all">
                                {session.worktree || session.directory}
                              </span>
                            </div>
                          </div>
                          {isSelected ? (
                            <Badge variant="secondary" className="shrink-0">
                              <Check className="size-3" aria-hidden /> in use
                            </Badge>
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
