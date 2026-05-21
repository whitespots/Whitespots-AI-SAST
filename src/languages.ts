import { extname } from "node:path";

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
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

export function detectLanguage(path: string): string | undefined {
  return LANGUAGE_BY_EXTENSION[extname(path).toLowerCase()];
}

export function isSupportedSource(path: string): boolean {
  return detectLanguage(path) !== undefined;
}
