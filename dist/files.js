import { lstat, readFile, readdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import ignoreFactory from "ignore";
import { detectLanguage, isSupportedSource } from "./languages.js";
const DEFAULT_IGNORES = [
    // VCS and editor metadata.
    ".git",
    ".hg",
    ".svn",
    ".idea",
    ".vscode",
    // JavaScript / TypeScript dependencies, build outputs, and framework caches.
    "node_modules",
    "**/node_modules/**",
    "bower_components",
    "**/bower_components/**",
    ".yarn",
    "**/.yarn/**",
    ".pnpm-store",
    "**/.pnpm-store/**",
    "dist",
    "**/dist/**",
    "build",
    "**/build/**",
    "coverage",
    "**/coverage/**",
    ".next",
    "**/.next/**",
    ".nuxt",
    "**/.nuxt/**",
    ".svelte-kit",
    "**/.svelte-kit/**",
    ".turbo",
    "**/.turbo/**",
    // Python virtualenvs, package caches, and generated test/type artifacts.
    ".venv",
    "**/.venv/**",
    "venv",
    "**/venv/**",
    "env",
    "**/env/**",
    "__pycache__",
    "**/__pycache__/**",
    ".pytest_cache",
    "**/.pytest_cache/**",
    ".mypy_cache",
    "**/.mypy_cache/**",
    ".ruff_cache",
    "**/.ruff_cache/**",
    "*.egg-info",
    "**/*.egg-info/**",
    // Go dependencies and compiled/test artifacts.
    "vendor",
    "**/vendor/**",
    "bin",
    "**/bin/**",
    "pkg/mod",
    "**/pkg/mod/**",
    // Java/Kotlin/Gradle/Maven outputs and local caches.
    "target",
    "**/target/**",
    ".gradle",
    "**/.gradle/**",
    ".mvn/wrapper",
    "**/.mvn/wrapper/**",
    "out",
    "**/out/**",
    "classes",
    "**/classes/**",
    // .NET / native build outputs commonly found in mixed repos.
    "obj",
    "**/obj/**",
    "cmake-build-*",
    "**/cmake-build-*/**",
    // Generated bundles and lockfiles.
    "*.min.js",
    "*.map",
    "*.lock",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml"
];
export async function collectSourceFiles(options) {
    const rootStat = await lstat(options.targetPath);
    const root = rootStat.isDirectory() ? options.targetPath : dirnameOfFile(options.targetPath);
    const ig = createIgnore().add(DEFAULT_IGNORES);
    await addGitIgnore(root, ig);
    const paths = rootStat.isDirectory()
        ? await walk(options.targetPath, root, ig)
        : [options.targetPath];
    const files = [];
    for (const absolutePath of paths) {
        if (!isSupportedSource(absolutePath)) {
            continue;
        }
        const stat = await lstat(absolutePath);
        if (!stat.isFile() || (options.skipLargeFiles && stat.size > options.maxFileBytes)) {
            continue;
        }
        const bytes = await readFile(absolutePath);
        if (isBinary(bytes)) {
            continue;
        }
        const content = bytes.toString("utf8");
        const relativePath = normalizePath(relative(root, absolutePath));
        files.push({
            absolutePath,
            relativePath,
            language: detectLanguage(absolutePath) ?? "Unknown",
            content,
            lineCount: content.split(/\r?\n/).length
        });
    }
    return files;
}
function createIgnore() {
    return ignoreFactory();
}
async function walk(current, root, ig) {
    const entries = await readdir(current, { withFileTypes: true });
    const paths = [];
    for (const entry of entries) {
        const absolutePath = join(current, entry.name);
        const relativePath = normalizePath(relative(root, absolutePath));
        if (ig.ignores(relativePath) || ig.ignores(`${relativePath}/`)) {
            continue;
        }
        if (entry.isDirectory()) {
            paths.push(...await walk(absolutePath, root, ig));
        }
        else if (entry.isFile()) {
            paths.push(absolutePath);
        }
    }
    return paths;
}
async function addGitIgnore(root, ig) {
    try {
        const content = await readFile(join(root, ".gitignore"), "utf8");
        ig.add(content);
    }
    catch {
        // Repositories are allowed to omit .gitignore.
    }
}
function isBinary(bytes) {
    const sample = bytes.subarray(0, Math.min(bytes.length, 8000));
    if (sample.includes(0)) {
        return true;
    }
    let suspicious = 0;
    for (const byte of sample) {
        if (byte < 7 || (byte > 14 && byte < 32)) {
            suspicious += 1;
        }
    }
    return sample.length > 0 && suspicious / sample.length > 0.3;
}
function dirnameOfFile(path) {
    const base = basename(path);
    return path.slice(0, Math.max(1, path.length - base.length - 1));
}
export function normalizePath(path) {
    return path.split("\\").join("/");
}
//# sourceMappingURL=files.js.map