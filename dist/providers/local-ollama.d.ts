import type { AiProvider, CodeRegion, Finding, ScanOptions } from "../types.js";
export declare class LocalOllamaProvider implements AiProvider {
    name: "local";
    analyze(region: CodeRegion, options: ScanOptions): Promise<Finding[]>;
    review(finding: Finding, region: CodeRegion, options: ScanOptions): Promise<boolean>;
}
