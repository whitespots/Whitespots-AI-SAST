import { collectSourceFiles } from "./files.js";
import { buildRegions, scoreSourceFile } from "./static-analysis.js";
import { createProvider } from "./providers/index.js";
import { normalizeAndFilterFindings } from "./validation.js";
import { progress } from "./progress.js";
import type { CodeRegion, Finding, ScanDepth, ScanOptions, ScanResult, SourceFile } from "./types.js";

export async function scanTarget(options: ScanOptions): Promise<ScanResult> {
  progress(`collecting source files from ${options.targetPath}`);
  const files = await collectSourceFiles(options);
  progress(`collected ${files.length} supported source file${files.length === 1 ? "" : "s"}`);
  const selectedFiles = selectFilesForScanMode(files, options.scanMode);
  if (selectedFiles.length !== files.length) {
    progress(`scan mode ${options.scanMode} selected ${selectedFiles.length}/${files.length} most interesting file${selectedFiles.length === 1 ? "" : "s"}`);
  }
  const regions = buildRegions(selectedFiles, options.maxChunkLines, options.mode);
  progress(`selected ${regions.length} security-sensitive code region${regions.length === 1 ? "" : "s"} for analysis`);
  if (regions.length === 0) {
    progress("no risky regions selected; emitting empty JSON results");
    return { results: [] };
  }

  const provider = await createProvider(options.provider);
  progress(`using provider ${provider.name}`);
  const findings: Finding[] = [];
  const regionByFinding = new Map<Finding, CodeRegion>();

  for (const [index, region] of regions.entries()) {
    progress(`analyzing region ${index + 1}/${regions.length}: ${region.file.relativePath}:${region.startLine}-${region.endLine}`);
    const regionFindings = await provider.analyze(region, options);
    progress(`region ${index + 1}/${regions.length} produced ${regionFindings.length} raw finding${regionFindings.length === 1 ? "" : "s"}`);
    for (const finding of regionFindings) {
      const normalizedPath = finding.file_path.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^\.\//, "");
      findings.push({ ...finding, file_path: normalizedPath || region.file.relativePath });
      regionByFinding.set(findings[findings.length - 1], region);
    }
  }

  let filtered = normalizeAndFilterFindings(findings, regions, options.mode);
  progress(`validated ${filtered.length} finding${filtered.length === 1 ? "" : "s"} after filtering`);
  if (options.secondPass && provider.review) {
    progress(`starting second-pass review for ${filtered.length} finding${filtered.length === 1 ? "" : "s"}`);
    const reviewed: Finding[] = [];
    for (const [index, finding] of filtered.entries()) {
      progress(`reviewing finding ${index + 1}/${filtered.length}: ${finding.file_path}:${finding.line_number}`);
      const region = regionByFinding.get(finding) ?? findRegionForFinding(regions, finding);
      if (region && await provider.review(finding, region, options)) {
        reviewed.push(finding);
      }
    }
    filtered = reviewed;
    progress(`second-pass review kept ${filtered.length} finding${filtered.length === 1 ? "" : "s"}`);
  }

  return { results: filtered };
}

function selectFilesForScanMode(files: SourceFile[], scanMode: ScanDepth): SourceFile[] {
  const limit = fileLimitForScanMode(scanMode);
  if (!limit || files.length <= limit) {
    return files;
  }

  return files
    .map((file) => ({ file, score: scoreSourceFile(file) }))
    .sort((a, b) => b.score - a.score || a.file.relativePath.localeCompare(b.file.relativePath))
    .slice(0, limit)
    .map((entry) => entry.file);
}

function fileLimitForScanMode(scanMode: ScanDepth): number | undefined {
  switch (scanMode) {
    case "fast":
      return 10;
    case "balanced":
      return 50;
    default:
      return undefined;
  }
}

function findRegionForFinding(regions: CodeRegion[], finding: Finding): CodeRegion | undefined {
  return regions.find((region) =>
    region.file.relativePath === finding.file_path &&
    finding.line_number >= region.startLine &&
    finding.line_number <= region.endLine
  );
}
