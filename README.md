# AI SAST Docker Scanner

Lightweight CLI-first AI SAST scanner that runs from one Docker container and emits structured JSON.

This is intentionally not a platform: no database, queue, dashboard, workers, or cloud services.

For these purposes we have another self-hosted platform https://docs.whitespots.io

## Build

Build the CLI image:

```bash
docker build -t ai-sast-scanner .
```

On first run, the container pulls the requested Ollama model if it is not already present. For fully offline local-model scanning, preload an Ollama model into the image at build time:

```bash
docker build \
  --build-arg PRELOAD_MODEL=true \
  --build-arg OLLAMA_MODEL=qwen2.5-coder:0.5b \
  -t ai-sast-scanner .
```

You can also mount an existing Ollama model store at `/models` instead of baking the model into the image.

Large first-run pulls can take several minutes. Override the pull timeout if needed:

```bash
docker run --rm \
  -e AI_SAST_PULL_TIMEOUT_MS=3600000 \
  -v "$(pwd):/scan" \
  ai-sast-scanner scan /scan --local --local-model qwen2.5-coder:0.5b
```

## Run Local Offline Scan

```bash
docker run --rm \
  -v "$(pwd):/scan" \
  ai-sast-scanner scan /scan --local --local-model qwen2.5-coder:0.5b
```

Scan a subdirectory:

```bash
docker run --rm \
  -v "$(pwd):/scan" \
  ai-sast-scanner scan /scan/project --local
```

Write JSON to a file:

```bash
docker run --rm \
  -v "$(pwd):/scan" \
  ai-sast-scanner scan /scan --local -o /scan/sast-results.json
```

The scanner always returns:

```json
{
  "results": []
}
```

Each finding includes `title`, `severity`, `description`, `remediation`, `details`, `file_path`, `line_number`, and `code_snippet`.

## External Providers

External providers are optional and run only when selected:

```bash
ai-sast-scanner scan ./repo \
  --provider openai \
  --model gpt-4.1 \
  --api-key "$OPENAI_API_KEY"
```

Or like:

```bash
docker run --rm \
  -v ai-sast-ollama:/models \
  -v "$(pwd):/scan" \
  ai-sast-scanner scan /scan \
  --provider grok \
  --model grok-4.20-0309-non-reasoning \
  --api-key "xai-....." \
  -o /scan/sast-results.json
```

Supported provider names:

- `local`
- `openai`
- `anthropic`
- `llama-remote`
- `grok`

API keys are never logged. Prefer environment variables for keys:

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `LLAMA_REMOTE_API_KEY`
- `GROK_API_KEY`

## Scan Behavior

The scanner:

- Recursively scans files and directories
- Reads `.gitignore`
- Skips binaries and large files
- Detects supported languages by extension
- Uses Tree-sitter where available to identify code symbols
- Ranks security-sensitive regions before AI analysis
- Chunks code by nearby risky sinks and sources
- Deduplicates and validates model findings

Supported languages include JavaScript, TypeScript, Python, Go, Java, PHP, Ruby, Rust, C#, C/C++, and Kotlin.

## Modes

```bash
ai-sast-scanner scan ./repo --mode conservative
ai-sast-scanner scan ./repo --mode balanced
ai-sast-scanner scan ./repo --mode aggressive
```

`conservative` filters harder for concrete evidence. `aggressive` sends more code regions to the model.

For Docker Desktop CPU-only runs, start with `qwen2.5-coder:0.5b`. If you have enough memory and want better findings, try `qwen2.5-coder:1.5b`. Larger tags such as `qwen2.5-coder` may require increasing Docker memory.

Useful CPU tuning options:

```bash
ai-sast-scanner scan ./repo --local \
  --local-model qwen2.5-coder:0.5b \
  --ctx-size 2048 \
  --timeout-ms 600000
```

Optional second-pass validation:

```bash
ai-sast-scanner scan ./repo --second-pass
```
