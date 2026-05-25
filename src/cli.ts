#!/usr/bin/env node
import { Command, InvalidArgumentError } from "commander";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { progress } from "./progress.js";
import type { ProviderName, ScanDepth, ScanMode, ScanOptions } from "./types.js";

const processWithWarningControls = process as NodeJS.Process & { noDeprecation?: boolean };
processWithWarningControls.noDeprecation = true;
process.on("warning", () => undefined);
(process as NodeJS.Process & { emitWarning: (...args: unknown[]) => boolean }).emitWarning = () => false;

const program = new Command();

function parsePositiveInt(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new InvalidArgumentError("Expected a positive integer.");
  }
  return parsed;
}

function parseProvider(value: string): ProviderName {
  const providers = new Set(["local", "openai", "anthropic", "llama-remote", "grok"]);
  if (!providers.has(value)) {
    throw new InvalidArgumentError(`Unsupported provider: ${value}`);
  }
  return value as ProviderName;
}

function parseMode(value: string): ScanMode {
  const modes = new Set(["conservative", "balanced", "aggressive"]);
  if (!modes.has(value)) {
    throw new InvalidArgumentError(`Unsupported mode: ${value}`);
  }
  return value as ScanMode;
}

function parseScanMode(value: string): ScanDepth {
  const modes = new Set(["fast", "balanced", "deep"]);
  if (!modes.has(value)) {
    throw new InvalidArgumentError(`Unsupported scan mode: ${value}`);
  }
  return value as ScanDepth;
}

program
  .name("whitespots-ai-sast")
  .description("Lightweight AI-powered SAST scanner that emits structured JSON findings.")
  .version("0.1.0");

program
  .command("scan")
  .argument("<target>", "File, directory, or git repository to scan")
  .option("--local", "Use the local self-hosted model provider", true)
  .option("--local-model <name>", "Local model name for Ollama", "qwen2.5-coder:0.5b")
  .option("--provider <provider>", "Provider: local, openai, anthropic, llama-remote, grok", parseProvider, "local")
  .option("--model <model>", "Remote provider model name")
  .option("--api-key <key>", "API key for external provider")
  .option("--format <format>", "Output format. Only json is supported.", "json")
  .option("-o, --output <file>", "Write JSON output to a file")
  .option("--timeout-ms <ms>", "Provider timeout in milliseconds", parsePositiveInt, 600000)
  .option("--retries <count>", "Provider retry count", parsePositiveInt, 2)
  .option("--ctx-size <tokens>", "Local model context size", parsePositiveInt, 2048)
  .option("--mode <mode>", "Scan mode: conservative, balanced, aggressive", parseMode, "balanced")
  .option("--scan-mode <mode>", "File selection depth: fast, balanced, deep", parseScanMode, "deep")
  .option("--second-pass", "Ask the provider to review generated findings before output", false)
  .option("--skip-large-files", "Skip files larger than --max-file-bytes", true)
  .option("--no-skip-large-files", "Read files even when larger than --max-file-bytes")
  .option("--max-file-bytes <bytes>", "Skip files larger than this size", parsePositiveInt, 750000)
  .option("--max-chunk-lines <lines>", "Maximum lines per AI analysis chunk", parsePositiveInt, 180)
  .action(async (target: string, raw: Record<string, unknown>) => {
    if (raw.format !== "json") {
      throw new Error("Only --format json is supported.");
    }

    const provider = raw.provider as ProviderName;
    const options: ScanOptions = {
      targetPath: resolve(target),
      format: "json",
      provider,
      local: Boolean(raw.local) || provider === "local",
      localModel: String(raw.localModel),
      model: raw.model ? String(raw.model) : undefined,
      apiKey: raw.apiKey ? String(raw.apiKey) : process.env[providerApiKeyEnv(provider)],
      output: raw.output ? resolve(String(raw.output)) : undefined,
      timeoutMs: Number(raw.timeoutMs),
      retries: Number(raw.retries),
      ctxSize: Number(raw.ctxSize),
      mode: raw.mode as ScanMode,
      scanMode: raw.scanMode as ScanDepth,
      secondPass: Boolean(raw.secondPass),
      skipLargeFiles: raw.skipLargeFiles !== false,
      maxFileBytes: Number(raw.maxFileBytes),
      maxChunkLines: Number(raw.maxChunkLines)
    };

    const { scanTarget } = await import("./scanner.js");
    progress(options.output ? `JSON output will be written to ${options.output}` : "JSON output will be printed to stdout when the scan finishes");
    const result = await scanTarget(options);
    const json = `${JSON.stringify(result, null, 2)}\n`;
    if (options.output) {
      await writeFile(options.output, json, "utf8");
      progress(`wrote JSON output to ${options.output}`);
    } else {
      progress("scan complete; printing JSON output to stdout");
      process.stdout.write(json);
    }
  });

function providerApiKeyEnv(provider: ProviderName): string {
  switch (provider) {
    case "openai":
      return "OPENAI_API_KEY";
    case "anthropic":
      return "ANTHROPIC_API_KEY";
    case "grok":
      return "GROK_API_KEY";
    case "llama-remote":
      return "LLAMA_REMOTE_API_KEY";
    default:
      return "AI_SAST_API_KEY";
  }
}

program.parseAsync().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const output = { results: [], error: message };
  process.stderr.write(`${JSON.stringify(output)}\n`);
  process.exitCode = 1;
});
