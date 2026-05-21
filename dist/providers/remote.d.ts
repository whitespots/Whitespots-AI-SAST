import type { AiProvider, CodeRegion, Finding, ProviderName, ScanOptions } from "../types.js";
export declare class RemoteProvider implements AiProvider {
    readonly name: Exclude<ProviderName, "local">;
    constructor(name: Exclude<ProviderName, "local">);
    analyze(region: CodeRegion, options: ScanOptions): Promise<Finding[]>;
    review(finding: Finding, region: CodeRegion, options: ScanOptions): Promise<boolean>;
    private complete;
    private baseUrl;
    private defaultModel;
}
