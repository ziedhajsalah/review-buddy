import type { DoneResult } from "@review-buddy/core/viewer-api";

// A verdict summary is short prose; anything larger is malformed (same limit
// as the plugin's /api/done).
const MAX_SUMMARY = 256 * 1024;

/** Checks a `done` payload from the renderer and keeps only the known fields. */
export function parseDoneResult(value: unknown): DoneResult {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object") throw new Error("invalid done result");
  const { verdict, summary } = value as Record<string, unknown>;
  const result: DoneResult = {};
  if (verdict !== undefined) {
    if (verdict !== "approve" && verdict !== "request_changes") throw new Error("invalid verdict");
    result.verdict = verdict;
  }
  if (summary !== undefined) {
    if (typeof summary !== "string" || summary.length > MAX_SUMMARY) {
      throw new Error("invalid summary");
    }
    result.summary = summary;
  }
  return result;
}
