import type { CodeRegion, Finding, ScanMode } from "./types.js";

export function normalizeAndFilterFindings(findings: Finding[], regions: CodeRegion[], mode: ScanMode): Finding[] {
  const fileLineBounds = new Map<string, number>();
  for (const region of regions) {
    fileLineBounds.set(region.file.relativePath, region.file.lineCount);
  }

  const seen = new Set<string>();
  const normalized: Finding[] = [];

  for (const finding of findings) {
    const cleaned = normalizeFinding(finding);
    const maxLine = fileLineBounds.get(cleaned.file_path);
    if (!maxLine || cleaned.line_number < 1 || cleaned.line_number > maxLine) {
      continue;
    }

    cleaned.code_snippet = snippetForFinding(cleaned, regions) || cleaned.code_snippet;

    if (mode === "conservative" && !hasConcreteEvidence(cleaned)) {
      continue;
    }

    const key = `${cleaned.file_path}:${cleaned.line_number}:${cleaned.title.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    normalized.push(cleaned);
  }

  return normalized.sort((a, b) => a.file_path.localeCompare(b.file_path) || a.line_number - b.line_number);
}

function normalizeFinding(finding: Finding): Finding {
  const filePath = normalizeRelativePath(finding.file_path);
  const lineNumber = Math.max(1, Math.floor(Number(finding.line_number) || 1));
  return {
    title: normalizeTitle(finding.title, finding.description, finding.details),
    severity: normalizeSeverity(finding),
    description: stripMarkdown(finding.description),
    remediation: stripMarkdown(finding.remediation),
    details: stripMarkdown(finding.details),
    file_path: filePath,
    line_number: lineNumber,
    code_snippet: stripSnippet(finding.code_snippet)
  };
}

function hasConcreteEvidence(finding: Finding): boolean {
  const text = `${finding.description} ${finding.details}`.toLowerCase();
  return !/\b(may|might|potentially|possibly|appears|could)\b/.test(text);
}

function stripMarkdown(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, "code block")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripSnippet(value: string): string {
  return value
    .replace(/```[a-zA-Z0-9_-]*\n?/g, "")
    .replace(/```/g, "")
    .replace(/\r\n/g, "\n")
    .trim();
}

function normalizeRelativePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^\.\//, "");
}

function snippetForFinding(finding: Finding, regions: CodeRegion[]): string {
  const region = regions.find((candidate) =>
    candidate.file.relativePath === finding.file_path &&
    finding.line_number >= candidate.startLine &&
    finding.line_number <= candidate.endLine
  );

  if (!region) {
    return "";
  }

  const lines = region.file.content.split(/\r?\n/);
  const startLine = Math.max(1, finding.line_number - 3);
  const endLine = Math.min(lines.length, finding.line_number + 3);
  return lines
    .slice(startLine - 1, endLine)
    .map((line, index) => `${startLine + index}: ${line}`)
    .join("\n")
    .trim();
}

function normalizeTitle(title: string, description: string, details: string): string {
  const cleanedTitle = stripMarkdown(title || "");
  const titleWithoutPrefixes = stripCwePrefixes(cleanedTitle);
  const cwe = inferCwe(`${cleanedTitle} ${description} ${details}`);
  if (!cwe) {
    return titleWithoutPrefixes || "Security Finding";
  }

  return `${cwe.id}: ${cwe.name}`;
}

function normalizeSeverity(finding: Finding): Finding["severity"] {
  const explicit = String(finding.severity ?? "").toLowerCase().trim();
  if (["critical", "high", "medium", "low", "info"].includes(explicit)) {
    return explicit as Finding["severity"];
  }

  const text = `${finding.title} ${finding.description} ${finding.details}`.toLowerCase();
  if (/cwe-78|command injection|rce|remote code execution|deserialization/.test(text)) {
    return "critical";
  }
  if (/cwe-89|sql injection|cwe-918|ssrf|cwe-611|xxe|hardcoded secret|hard-coded secret|private key|api key|auth bypass|idor/.test(text)) {
    return "high";
  }
  if (/cwe-79|xss|path traversal|directory traversal|csrf|template injection|ssti|prototype pollution|file inclusion|lfi|rfi/.test(text)) {
    return "medium";
  }
  if (/information disclosure|verbose error|debug/.test(text)) {
    return "low";
  }
  return "medium";
}

function inferCwe(text: string): { id: string; name: string } | undefined {
  const normalized = text.toLowerCase();
  const mappings: Array<{ pattern: RegExp; id: string; name: string }> = [
    { pattern: /sql injection|sql construction|createquery|query string/, id: "CWE-89", name: "SQL Injection" },
    { pattern: /command injection|os command|shell execution|exec\(|runtime\.exec|processbuilder/, id: "CWE-78", name: "OS Command Injection" },
    { pattern: /xss|cross-site scripting|innerhtml|document\.write/, id: "CWE-79", name: "Cross-Site Scripting" },
    { pattern: /path traversal|directory traversal|\.\.\//, id: "CWE-22", name: "Path Traversal" },
    { pattern: /ssrf|server-side request forgery/, id: "CWE-918", name: "Server-Side Request Forgery" },
    { pattern: /hardcoded secret|hard-coded secret|api key|password|token|private key/, id: "CWE-798", name: "Hardcoded Credentials" },
    { pattern: /xxe|xml external entity/, id: "CWE-611", name: "XML External Entity" },
    { pattern: /deserialization|deserialize|pickle|objectinputstream|unserialize/, id: "CWE-502", name: "Insecure Deserialization" },
    { pattern: /template injection|ssti/, id: "CWE-1336", name: "Server-Side Template Injection" },
    { pattern: /prototype pollution|__proto__|constructor\.prototype/, id: "CWE-1321", name: "Prototype Pollution" },
    { pattern: /idor|insecure direct object reference|authorization bypass|auth bypass/, id: "CWE-639", name: "Authorization Bypass Through User-Controlled Key" },
    { pattern: /csrf|cross-site request forgery/, id: "CWE-352", name: "Cross-Site Request Forgery" },
    { pattern: /file inclusion|lfi|rfi/, id: "CWE-98", name: "Improper Control of Filename for Include/Require Statement" }
  ];

  return mappings.find((mapping) => mapping.pattern.test(normalized));
}

function stripCwePrefixes(title: string): string {
  return title
    .replace(/^(?:(?:CWE-\d+|Unknown CWE)\s*:?\s*)+/i, "")
    .replace(/\bUnknown CWE\s*:?\s*/gi, "")
    .replace(/\bCWE-\d+\s*:?\s*/gi, "")
    .replace(/^\bPotential\b\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}
