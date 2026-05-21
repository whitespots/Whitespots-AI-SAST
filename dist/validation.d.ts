import type { CodeRegion, Finding, ScanMode } from "./types.js";
export declare function normalizeAndFilterFindings(findings: Finding[], regions: CodeRegion[], mode: ScanMode): Finding[];
