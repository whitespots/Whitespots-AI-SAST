export type OutputFormat = "json";
export type ScanMode = "conservative" | "balanced" | "aggressive";
export type ScanDepth = "fast" | "balanced" | "deep";
export type ProviderName = "local" | "openai" | "anthropic" | "llama-remote" | "grok";
export interface ScanOptions {
    targetPath: string;
    format: OutputFormat;
    provider: ProviderName;
    local: boolean;
    localModel: string;
    model?: string;
    apiKey?: string;
    output?: string;
    timeoutMs: number;
    retries: number;
    ctxSize: number;
    mode: ScanMode;
    scanMode: ScanDepth;
    secondPass: boolean;
    skipLargeFiles: boolean;
    maxFileBytes: number;
    maxChunkLines: number;
}
export interface Finding {
    title: string;
    severity: "critical" | "high" | "medium" | "low" | "info";
    description: string;
    remediation: string;
    details: string;
    file_path: string;
    line_number: number;
    code_snippet: string;
}
export interface ScanResult {
    results: Finding[];
}
export interface SourceFile {
    absolutePath: string;
    relativePath: string;
    language: string;
    content: string;
    lineCount: number;
}
export interface CodeRegion {
    file: SourceFile;
    startLine: number;
    endLine: number;
    code: string;
    symbols: string[];
    riskSignals: RiskSignal[];
    score: number;
}
export interface RiskSignal {
    kind: string;
    line: number;
    match: string;
    severity: number;
}
export interface AiProvider {
    name: ProviderName;
    analyze(region: CodeRegion, options: ScanOptions): Promise<Finding[]>;
    review?(finding: Finding, region: CodeRegion, options: ScanOptions): Promise<boolean>;
}
