import type { CodeRegion, RiskSignal, ScanMode, SourceFile } from "./types.js";
import { parseSymbolsWithTreeSitter } from "./ast.js";

const SIGNALS: Array<{ kind: string; severity: number; pattern: RegExp }> = [
  { kind: "command-execution", severity: 10, pattern: /\b(exec|execSync|spawn|spawnSync|system|popen|Runtime\.getRuntime\(\)\.exec|ProcessBuilder|Command::new|subprocess\.(run|Popen|call)|os\.system|shell_exec|passthru)\b/ },
  { kind: "sql-construction", severity: 9, pattern: /\b(query|execute|raw|createQuery|prepareStatement|Statement)\s*\(|SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM/i },
  { kind: "ssrf", severity: 8, pattern: /\b(fetch|axios|request|http\.Get|http\.Post|requests\.(get|post)|URI\.create|URL\(|curl_exec)\b/ },
  { kind: "path-traversal", severity: 8, pattern: /\b(readFile|writeFile|createReadStream|sendFile|open|FileInputStream|Paths\.get|path\.join|fs\.readFile|fopen)\b/ },
  { kind: "xss", severity: 7, pattern: /\b(innerHTML|outerHTML|dangerouslySetInnerHTML|document\.write|render_template_string|html_safe|raw\(|v-html)\b/ },
  { kind: "deserialization", severity: 8, pattern: /\b(yaml\.load|pickle\.loads?|ObjectInputStream|BinaryFormatter|Marshal\.load|unserialize|deserialize|readObject)\b/ },
  { kind: "xxe", severity: 8, pattern: /\b(DocumentBuilderFactory|SAXParserFactory|XMLInputFactory|lxml|XmlReader|simplexml_load|DOMDocument)\b/ },
  { kind: "template-injection", severity: 7, pattern: /\b(render_template_string|Template\(|jinja2|Handlebars\.compile|new\s+Function|eval\()\b/ },
  { kind: "prototype-pollution", severity: 7, pattern: /\b(__proto__|constructor\.prototype|Object\.assign|lodash\.merge|merge\s*\()\b/ },
  { kind: "secret", severity: 9, pattern: /(api[_-]?key|secret|password|passwd|token|private[_-]?key)\s*[:=]\s*["'][^"']{12,}["']/i },
  { kind: "authz", severity: 6, pattern: /\b(isAdmin|role|permission|authorize|authenticated|ownerId|userId|accountId|tenantId)\b/ },
  { kind: "csrf", severity: 5, pattern: /\b(post|put|patch|delete)\s*\(|router\.(post|put|patch|delete)|app\.(post|put|patch|delete)\b/i }
];

const SOURCE_HINTS = /\b(req\.|request\.|params|query|body|headers|cookies|argv|env|stdin|Form|input|user(Id|Name)?|accountId|tenantId)\b/i;
const STRING_CONCAT = /(`[^`]*\$\{|["'][^"']*["']\s*\+|\+\s*["'][^"']*["'])/;

export function buildRegions(files: SourceFile[], maxChunkLines: number, mode: ScanMode): CodeRegion[] {
  const regions: CodeRegion[] = [];
  for (const file of files) {
    regions.push(...regionsForFile(file, maxChunkLines, mode));
  }

  return regions
    .filter((region) => mode === "aggressive" || region.score >= minimumScore(mode))
    .sort((a, b) => b.score - a.score);
}

export function scoreSourceFile(file: SourceFile): number {
  const lines = file.content.split(/\r?\n/);
  const signals = collectSignals(lines);
  return scoreRegion(file.content, signals);
}

function regionsForFile(file: SourceFile, maxChunkLines: number, mode: ScanMode): CodeRegion[] {
  const lines = file.content.split(/\r?\n/);
  const signals = collectSignals(lines);
  const astSymbols = parseSymbolsWithTreeSitter(file);
  const symbols = astSymbols.length > 0
    ? astSymbols.map((symbol) => ({ name: symbol.name, line: symbol.startLine }))
    : collectSymbols(lines);

  if (signals.length === 0 && mode !== "aggressive") {
    return [];
  }

  const windows = signals.length > 0
    ? windowsAroundSignals(signals, lines.length, maxChunkLines)
    : fullFileWindows(lines.length, maxChunkLines);

  return windows.map(([startLine, endLine]) => {
    const code = lines.slice(startLine - 1, endLine).join("\n");
    const regionSignals = signals.filter((signal) => signal.line >= startLine && signal.line <= endLine);
    return {
      file,
      startLine,
      endLine,
      code,
      symbols: symbols.filter((symbol) => symbol.line >= Math.max(1, startLine - 20) && symbol.line <= endLine + 20).map((symbol) => symbol.name),
      riskSignals: regionSignals,
      score: scoreRegion(code, regionSignals)
    };
  });
}

function collectSignals(lines: string[]): RiskSignal[] {
  const signals: RiskSignal[] = [];
  lines.forEach((line, index) => {
    for (const signal of SIGNALS) {
      const match = line.match(signal.pattern);
      if (match) {
        signals.push({
          kind: signal.kind,
          line: index + 1,
          match: truncate(match[0], 120),
          severity: signal.severity
        });
      }
    }
  });
  return signals;
}

function collectSymbols(lines: string[]): Array<{ name: string; line: number }> {
  const symbols: Array<{ name: string; line: number }> = [];
  const patterns = [
    /\b(function|def|func)\s+([A-Za-z_][\w]*)/,
    /\b(class|interface|struct|enum)\s+([A-Za-z_][\w]*)/,
    /\b([A-Za-z_][\w]*)\s*=\s*(async\s*)?\([^)]*\)\s*=>/,
    /\b(public|private|protected)?\s*(static\s+)?[A-Za-z_<>,\[\]?]+\s+([A-Za-z_][\w]*)\s*\(/
  ];

  lines.forEach((line, index) => {
    for (const pattern of patterns) {
      const match = line.match(pattern);
      if (match) {
        symbols.push({ name: match[3] ?? match[2] ?? match[1], line: index + 1 });
        break;
      }
    }
  });

  return symbols;
}

function windowsAroundSignals(signals: RiskSignal[], lineCount: number, maxChunkLines: number): Array<[number, number]> {
  const windows: Array<[number, number]> = [];
  const radius = Math.max(20, Math.floor(maxChunkLines / 2));

  for (const signal of signals) {
    const start = Math.max(1, signal.line - radius);
    const end = Math.min(lineCount, start + maxChunkLines - 1);
    const normalizedStart = Math.max(1, end - maxChunkLines + 1);
    mergeWindow(windows, [normalizedStart, end]);
  }

  return windows;
}

function fullFileWindows(lineCount: number, maxChunkLines: number): Array<[number, number]> {
  const windows: Array<[number, number]> = [];
  for (let start = 1; start <= lineCount; start += maxChunkLines) {
    windows.push([start, Math.min(lineCount, start + maxChunkLines - 1)]);
  }
  return windows;
}

function mergeWindow(windows: Array<[number, number]>, next: [number, number]): void {
  const previous = windows[windows.length - 1];
  if (previous && next[0] <= previous[1] + 10) {
    previous[1] = Math.max(previous[1], next[1]);
    return;
  }
  windows.push(next);
}

function scoreRegion(code: string, signals: RiskSignal[]): number {
  const base = signals.reduce((total, signal) => total + signal.severity, 0);
  const sourceBonus = SOURCE_HINTS.test(code) ? 5 : 0;
  const concatBonus = STRING_CONCAT.test(code) ? 3 : 0;
  return base + sourceBonus + concatBonus;
}

function minimumScore(mode: ScanMode): number {
  switch (mode) {
    case "conservative":
      return 10;
    case "aggressive":
      return 0;
    default:
      return 6;
  }
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 3)}...`;
}
