import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

import { opencodeBin } from "@/lib/opencode/sessions";
import { ROOT } from "@/lib/paths";
import { childEnv, stripAnsi } from "@/lib/util";

const execFileAsync = promisify(execFile);

export interface AgentRunOptions {
  model: string;
  prompt: string;
  agent?: string;
  cwd?: string;
  timeoutMs?: number;
}

interface StreamEvent {
  type?: string;
  part?: {
    id?: string;
    text?: string;
    reason?: string;
  };
  error?: { message?: string };
  message?: string;
}

/**
 * Run a headless OpenCode turn and return the assistant text.
 *
 * `opencode run` v1.19 can linger for ~10 minutes after the model is done, so we
 * use `--format json`, watch for `step_finish`, then terminate the process
 * group. The model itself usually finishes in seconds.
 */
export async function runAgent(options: AgentRunOptions): Promise<string> {
  const agent = options.agent || "linkedin-writer";
  const args = [
    "run",
    "--format",
    "json",
    "-m",
    options.model,
    "--agent",
    agent,
    options.prompt
  ];

  const child = spawn(opencodeBin(), args, {
    cwd: options.cwd || ROOT,
    env: childEnv(),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"]
  });

  const textParts = new Map<string, string>();
  let stderr = "";
  let buffer = "";
  let finished = false;
  let failure: string | null = null;

  let resolveDone: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const finish = () => {
    if (finished) return;
    finished = true;
    resolveDone();
  };

  const handleEvent = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let event: StreamEvent;
    try {
      event = JSON.parse(trimmed) as StreamEvent;
    } catch {
      return;
    }

    if (event.type === "text" && event.part?.text) {
      const key = event.part.id || `text-${textParts.size}`;
      textParts.set(key, event.part.text);
      return;
    }

    if (event.type === "step_finish") {
      // Allow any trailing text events to arrive before shutting down.
      setTimeout(finish, 250);
      return;
    }

    if (event.type === "error") {
      failure =
        event.error?.message || event.message || "OpenCode run reported an error.";
      finish();
    }
  };

  child.stdout?.on("data", (chunk: Buffer) => {
    buffer += chunk.toString("utf8");
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      handleEvent(line);
      newline = buffer.indexOf("\n");
    }
  });

  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
    if (stderr.length > 40_000) stderr = stderr.slice(-20_000);
  });

  child.on("error", (error) => {
    failure = error.message;
    finish();
  });

  child.on("exit", () => {
    if (buffer.trim()) handleEvent(buffer);
    finish();
  });

  const timeoutMs = options.timeoutMs ?? 6 * 60_000;
  const timer = setTimeout(() => {
    if (!finished) {
      failure = failure || `OpenCode run timed out after ${Math.round(timeoutMs / 1000)}s.`;
      finish();
    }
  }, timeoutMs);

  await done;
  clearTimeout(timer);

  // The CLI can leave a child server holding the pipes. Terminate the group.
  if (child.pid) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // already gone
    }
    const pid = child.pid;
    setTimeout(() => {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        // already gone
      }
    }, 1_000).unref?.();
  }

  const text = [...textParts.values()].join("").trim();
  if (text) return text;

  const stderrText = stripAnsi(stderr).trim();
  if (failure) {
    throw new Error(
      stderrText ? `${failure}\n${stderrText.slice(-800)}` : failure
    );
  }
  throw new Error(
    `OpenCode run produced no text.${stderrText ? ` ${stderrText.slice(-800)}` : ""}`
  );
}

/** Pull the first JSON object out of a model response. */
export function extractJson<T>(text: string): T | null {
  const cleaned = text
    .replace(/^\s*```(?:json)?\s*/gim, "")
    .replace(/\s*```\s*$/gim, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // fall through
  }

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    const slice = cleaned.slice(start, end + 1);
    try {
      return JSON.parse(slice) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export interface AgentJsonResult<T> {
  data: T | null;
  raw: string;
  error?: string;
}

export async function runAgentJson<T>(
  options: AgentRunOptions,
  validate?: (value: unknown) => T
): Promise<AgentJsonResult<T>> {
  const raw = await runAgent(options);
  const parsed = extractJson<unknown>(raw);
  if (parsed === null) {
    return { data: null, raw, error: "Model did not return valid JSON." };
  }
  if (validate) {
    try {
      return { data: validate(parsed), raw };
    } catch (error) {
      return {
        data: null,
        raw,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }
  return { data: parsed as T, raw };
}

let modelCache: { at: number; models: string[] } | null = null;

export async function listModels(force = false): Promise<string[]> {
  if (!force && modelCache && Date.now() - modelCache.at < 5 * 60_000) {
    return modelCache.models;
  }
  try {
    const { stdout } = await execFileAsync(opencodeBin(), ["models"], {
      cwd: ROOT,
      env: childEnv(),
      timeout: 60_000,
      maxBuffer: 8 * 1024 * 1024
    });
    const models = stripAnsi(stdout)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[a-z0-9_-]+\/.+/i.test(line))
      .sort();
    modelCache = { at: Date.now(), models };
    return models;
  } catch {
    return [];
  }
}
