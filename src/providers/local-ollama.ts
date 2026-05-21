import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import type { AiProvider, CodeRegion, Finding, ScanOptions } from "../types.js";
import { buildAnalysisPrompt, buildReviewPrompt } from "./prompts.js";
import { parseFindings, parseReview } from "./json.js";
import { withRetries } from "./retry.js";
import { progress, withHeartbeat } from "../progress.js";

const OLLAMA_URL = process.env.OLLAMA_HOST?.startsWith("http")
  ? process.env.OLLAMA_HOST
  : "http://127.0.0.1:11434";

let serverStarted = false;
const DEFAULT_PULL_TIMEOUT_MS = 30 * 60 * 1000;
const readyModels = new Set<string>();

export class LocalOllamaProvider implements AiProvider {
  name = "local" as const;

  async analyze(region: CodeRegion, options: ScanOptions): Promise<Finding[]> {
    await ensureOllama(options.localModel, options.timeoutMs);
    const response = await withHeartbeat(
      `still analyzing ${region.file.relativePath}:${region.startLine}-${region.endLine}`,
      withRetries(
        () => generate(options.localModel, buildAnalysisPrompt(region), options),
        options.retries,
        options.timeoutMs
      ),
      15000
    );
    return parseFindings(response);
  }

  async review(finding: Finding, region: CodeRegion, options: ScanOptions): Promise<boolean> {
    await ensureOllama(options.localModel, options.timeoutMs);
    const response = await withHeartbeat(
      `still reviewing ${finding.file_path}:${finding.line_number}`,
      withRetries(
        () => generate(options.localModel, buildReviewPrompt(finding, region), options),
        options.retries,
        options.timeoutMs
      ),
      15000
    );
    return parseReview(response);
  }
}

async function ensureOllama(model: string, timeoutMs: number): Promise<void> {
  if (readyModels.has(model)) {
    return;
  }

  if (await isOllamaReady()) {
    await ensureModel(model, timeoutMs);
    progress(`warming local model ${model}`);
    await withHeartbeat(`still warming local model ${model}`, warmModel(model, timeoutMs));
    readyModels.add(model);
    progress(`local model ${model} is ready`);
    return;
  }

  if (!serverStarted) {
    serverStarted = true;
    progress("starting local Ollama runtime");
    const child = spawn("ollama", ["serve"], {
      detached: true,
      stdio: "ignore"
    });
    child.unref();
  }

  const deadline = Date.now() + Math.min(timeoutMs, 60000);
  while (Date.now() < deadline) {
    if (await isOllamaReady()) {
      await ensureModel(model, timeoutMs);
      progress(`warming local model ${model}`);
      await withHeartbeat(`still warming local model ${model}`, warmModel(model, timeoutMs));
      readyModels.add(model);
      progress(`local model ${model} is ready`);
      return;
    }
    await sleep(500);
  }

  throw new Error("Local Ollama runtime did not become ready. Ensure ollama is installed in the container and the model is available.");
}

async function ensureModel(model: string, timeoutMs: number): Promise<void> {
  if (await hasModel(model)) {
    progress(`local model ${model} is available`);
    return;
  }

  progress(`pulling local model ${model}; this can take several minutes on first run`);
  await pullModel(model, Math.max(timeoutMs, configuredPullTimeout()));
}

async function isOllamaReady(): Promise<boolean> {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    return response.ok;
  } catch {
    return false;
  }
}

async function hasModel(model: string): Promise<boolean> {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!response.ok) {
      return false;
    }

    const body = await response.json() as { models?: Array<{ name?: string; model?: string }> };
    const names = body.models?.flatMap((entry) => [entry.name, entry.model].filter(Boolean)) ?? [];
    return names.some((name) => name === model || name === `${model}:latest`);
  } catch {
    return false;
  }
}

async function pullModel(model: string, timeoutMs: number): Promise<void> {
  const response = await fetch(`${OLLAMA_URL}/api/pull`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: model,
      stream: true
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Unable to pull local model "${model}" before scanning: ${body || response.status}`);
  }

  if (!response.body) {
    progress(`finished pulling local model ${model}`);
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let lastMessage = "";
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      lastMessage = emitPullProgress(line, lastMessage);
    }
  }

  if (buffer.trim()) {
    emitPullProgress(buffer, lastMessage);
  }
  progress(`finished pulling local model ${model}`);
}

function configuredPullTimeout(): number {
  const raw = process.env.AI_SAST_PULL_TIMEOUT_MS;
  const parsed = raw ? Number.parseInt(raw, 10) : DEFAULT_PULL_TIMEOUT_MS;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_PULL_TIMEOUT_MS;
}

function emitPullProgress(line: string, lastMessage: string): string {
  try {
    const event = JSON.parse(line) as {
      status?: string;
      digest?: string;
      total?: number;
      completed?: number;
    };
    const status = event.status ?? "pulling";
    const percent = event.total && event.completed
      ? ` ${Math.min(100, Math.round((event.completed / event.total) * 100))}%`
      : "";
    const digest = event.digest ? ` ${event.digest.slice(0, 19)}` : "";
    const message = `${status}${percent}${digest}`;
    if (message !== lastMessage) {
      progress(message);
    }
    return message;
  } catch {
    return lastMessage;
  }
}

async function warmModel(model: string, timeoutMs: number): Promise<void> {
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      prompt: "Return {\"results\":[]}",
      stream: false,
      options: { temperature: 0 }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!response.ok) {
    const body = await response.text();
    if (body.includes("not found") || body.includes("pull model")) {
      throw new Error(`Local model "${model}" is not available in the image. Preload it during image build or mount an Ollama model store.`);
    }
    throw new Error(formatOllamaError("warmup", response.status, body));
  }
}

async function generate(model: string, prompt: string, options: ScanOptions): Promise<string> {
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      format: "json",
      options: {
        temperature: 0,
        num_ctx: options.ctxSize,
        num_predict: 1024
      }
    }),
    signal: AbortSignal.timeout(options.timeoutMs)
  });

  if (!response.ok) {
    throw new Error(formatOllamaError("generation", response.status, await response.text()));
  }

  const body = await response.json() as { response?: string };
  return body.response ?? "{\"results\":[]}";
}

function formatOllamaError(action: string, status: number, body: string): string {
  const normalizedBody = body.replace(/\s+/g, " ").trim();
  const hint = /memory|load|runner|terminated|cuda|metal|no such file|failed/i.test(normalizedBody)
    ? " Hint: the model may be too large for the Docker memory limit. Try --local-model qwen2.5-coder:1.5b or increase Docker Desktop memory."
    : "";
  return `Ollama ${action} failed: ${status}${normalizedBody ? ` ${normalizedBody}` : ""}.${hint}`;
}
