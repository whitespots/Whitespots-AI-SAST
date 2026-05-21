export function parseFindings(text) {
    const parsed = parseJsonObject(text);
    if (!parsed || !Array.isArray(parsed.results)) {
        return [];
    }
    return parsed.results
        .map(normalizeFinding)
        .filter((finding) => finding !== undefined);
}
export function parseReview(text) {
    const parsed = parseJsonObject(text);
    return Boolean(parsed && typeof parsed === "object" && "valid" in parsed && parsed.valid === true);
}
function parseJsonObject(text) {
    const trimmed = text.trim();
    try {
        return JSON.parse(trimmed);
    }
    catch {
        const start = trimmed.indexOf("{");
        const end = trimmed.lastIndexOf("}");
        if (start === -1 || end === -1 || end <= start) {
            return undefined;
        }
        try {
            return JSON.parse(trimmed.slice(start, end + 1));
        }
        catch {
            return undefined;
        }
    }
}
function normalizeFinding(value) {
    if (!value || typeof value !== "object") {
        return undefined;
    }
    const candidate = value;
    const lineNumber = Number(candidate.line_number);
    const finding = {
        title: clean(candidate.title) || "Security Finding",
        severity: normalizeSeverity(candidate.severity),
        description: clean(candidate.description),
        remediation: clean(candidate.remediation),
        details: clean(candidate.details),
        file_path: clean(candidate.file_path),
        line_number: Number.isFinite(lineNumber) && lineNumber > 0 ? Math.floor(lineNumber) : 1,
        code_snippet: cleanMultiline(candidate.code_snippet)
    };
    if (!finding.description || !finding.remediation || !finding.details || !finding.file_path) {
        return undefined;
    }
    return finding;
}
function clean(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}
function normalizeSeverity(value) {
    const normalized = typeof value === "string" ? value.toLowerCase().trim() : "";
    if (["critical", "high", "medium", "low", "info"].includes(normalized)) {
        return normalized;
    }
    return "medium";
}
function cleanMultiline(value) {
    return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
}
//# sourceMappingURL=json.js.map