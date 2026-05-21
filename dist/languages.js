import { extname } from "node:path";
const LANGUAGE_BY_EXTENSION = {
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".py": "Python",
    ".go": "Go",
    ".java": "Java",
    ".php": "PHP",
    ".rb": "Ruby",
    ".rs": "Rust",
    ".cs": "C#",
    ".c": "C",
    ".h": "C/C++",
    ".cc": "C++",
    ".cpp": "C++",
    ".cxx": "C++",
    ".hpp": "C++",
    ".kt": "Kotlin",
    ".kts": "Kotlin"
};
export function detectLanguage(path) {
    return LANGUAGE_BY_EXTENSION[extname(path).toLowerCase()];
}
export function isSupportedSource(path) {
    return detectLanguage(path) !== undefined;
}
//# sourceMappingURL=languages.js.map