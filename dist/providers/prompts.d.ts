import type { CodeRegion, Finding } from "../types.js";
export declare function buildAnalysisPrompt(region: CodeRegion): string;
export declare function buildReviewPrompt(finding: Finding, region: CodeRegion): string;
