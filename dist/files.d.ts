import type { ScanOptions, SourceFile } from "./types.js";
export declare function collectSourceFiles(options: ScanOptions): Promise<SourceFile[]>;
export declare function normalizePath(path: string): string;
