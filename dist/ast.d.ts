import type { SourceFile } from "./types.js";
export interface AstSymbol {
    name: string;
    startLine: number;
    endLine: number;
}
export declare function parseSymbolsWithTreeSitter(file: SourceFile): AstSymbol[];
