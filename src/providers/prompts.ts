import type { CodeRegion, Finding } from "../types.js";

export function buildAnalysisPrompt(region: CodeRegion): string {
  const signals = region.riskSignals
    .map((signal) => `- ${signal.kind} at line ${signal.line}: ${signal.match}`)
    .join("\n") || "- none";

  const symbols = region.symbols.length > 0 ? region.symbols.join(", ") : "none";

  return `You are a senior application security SAST reviewer.
Return only valid JSON with this exact root shape: {"results":[]}.
Do not include markdown, prose, comments, or extra root fields.

Analyze only the provided code region for exploitable vulnerabilities.
Prefer confirmed source-to-sink issues. Avoid speculative findings.
Every result must include exactly these fields:
title, severity, description, remediation, details, file_path, line_number, code_snippet.
The title must contain at most one CWE identifier, for example "CWE-89: SQL Injection".
If no CWE can be identified, use a concise vulnerability title without "Unknown CWE".
severity must be one of: critical, high, medium, low, info.
line_number must be the most accurate vulnerable line in the original file.
code_snippet must be a short plain-text snippet copied from the vulnerable code, without markdown fences.

File: ${region.file.relativePath}
Language: ${region.file.language}
Region lines: ${region.startLine}-${region.endLine}
Nearby symbols: ${symbols}
Static risk signals:
${signals}

Code:
\`\`\`${region.file.language.toLowerCase()}
${withLineNumbers(region.code, region.startLine)}
\`\`\``;
}

export function buildReviewPrompt(finding: Finding, region: CodeRegion): string {
  return `You are validating a SAST finding. Return only {"valid":true} or {"valid":false}.
Mark false if the issue is speculative, lacks user-controlled input where required, names the wrong file or line, or is not security relevant.

Finding:
${JSON.stringify(finding)}

Code:
\`\`\`
${withLineNumbers(region.code, region.startLine)}
\`\`\``;
}

function withLineNumbers(code: string, startLine: number): string {
  return code
    .split(/\r?\n/)
    .map((line, index) => `${String(startLine + index).padStart(5, " ")} | ${line}`)
    .join("\n");
}
