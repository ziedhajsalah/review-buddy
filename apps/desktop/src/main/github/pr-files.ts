/**
 * Source C over the GitHub API: the bytes of a PR's own files, at its head or
 * merge base. Knows nothing about how the PR was opened.
 */
import type { ParsedFile } from "@review-buddy/core/diff";
import type { ReviewDataSource } from "@review-buddy/core/source";
import { type GitHubDeps, repoCalls } from "./http.ts";
import { type PrRef, parsePrRef, SHA } from "./pr-ref.ts";

/** What a file read needs from the diff: the names, the kind of change, binary. */
export type DiffFileInfo = Pick<ParsedFile, "path" | "oldPath" | "changeType" | "binary">;

/**
 * Source C over the GitHub API: the bytes of the PR's own files at its head
 * or merge base. An open PR uses it, and so does a saved review (US-16),
 * which keeps the file list and the two SHAs.
 */
export function prFileReader(
  prRef: PrRef,
  shas: { headSha: string; baseSha: string },
  files: () => Promise<Map<string, DiffFileInfo>>,
  deps: GitHubDeps,
): ReviewDataSource["fileContent"] {
  const ref = parsePrRef(prRef);
  if (!SHA.test(shas.headSha) || !SHA.test(shas.baseSha)) throw new Error("Not commit SHAs.");
  const { repoUrl, get, fail } = repoCalls(ref, deps);
  return async (path, side) => {
    // Only the PR's own files (the same set as allowedPaths of the resolved
    // review: resolution keeps every diff file).
    const file = (await files()).get(path);
    if (!file) throw new Error(`unknown path: ${path}`);
    if (file.binary) return "";
    if (side === "head" && file.changeType === "deleted") return "";
    if (side === "base" && file.changeType === "added") return "";
    // A renamed file has its old name on the base side.
    const repoPath = side === "base" ? (file.oldPath ?? path) : path;
    const sha = side === "base" ? shas.baseSha : shas.headSha;
    const res = await get(
      `${repoUrl}/contents/${encodePath(repoPath)}?ref=${sha}`,
      "application/vnd.github.raw+json",
    );
    if (res.status === 404) return "";
    if (!res.ok) await fail(res, `${repoPath} at ${sha.slice(0, 7)}`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) return "";
    const text = await res.text();
    return text.length > MAX_FILE_BYTES ? "" : text;
  };
}

/** Bigger files are not expanded (the viewer would not cope anyway). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** A repo path as URL path segments, each encoded; no empty, "." or ".." segment. */
export function encodePath(path: string): string {
  const parts = path.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`Unsafe path: ${path}`);
  }
  return parts.map(encodeURIComponent).join("/");
}
