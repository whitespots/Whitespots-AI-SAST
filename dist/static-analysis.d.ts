import type { CodeRegion, ScanMode, SourceFile } from "./types.js";
export declare function buildRegions(files: SourceFile[], maxChunkLines: number, mode: ScanMode): CodeRegion[];
export declare function scoreSourceFile(file: SourceFile): number;
