/**
 * GitHub names from outside (IPC, the command line, saved files): owner, repo,
 * PR number, commit SHA. Everything is checked here before it goes into a URL,
 * a file path or a git command.
 */
export interface PrRef {
  owner: string;
  repo: string;
  number: number;
}

const NAME = /^[A-Za-z0-9_.-]{1,100}$/;
export const SHA = /^[0-9a-f]{40}$/;

/** A GitHub owner or repository name that is safe in a URL path. */
export function isRepoName(s: string): boolean {
  return NAME.test(s) && s !== "." && s !== "..";
}

/** Checks a PR reference before it goes into a URL. */
export function parsePrRef(ref: PrRef): PrRef {
  const { owner, repo, number } = ref;
  if (!isRepoName(owner) || !isRepoName(repo)) {
    throw new Error(`Not a GitHub repository: ${owner}/${repo}`);
  }
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`Not a PR number: ${number}`);
  return { owner, repo, number };
}

/** "owner/repo#123" or "https://github.com/owner/repo/pull/123". */
export function parsePrArg(value: string): PrRef {
  const m =
    /^([^/#\s]+)\/([^/#\s]+)#(\d+)$/.exec(value.trim()) ??
    /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)\/?$/.exec(value.trim());
  if (!m) throw new Error(`Expected owner/repo#123 or a github.com PR URL, got "${value}"`);
  return parsePrRef({ owner: m[1]!, repo: m[2]!, number: Number(m[3]) });
}

/** `owner/name` with both parts safe in a URL path, or null. */
export function parseFullName(value: unknown): { owner: string; repo: string } | null {
  if (typeof value !== "string") return null;
  const [owner, repo, ...rest] = value.split("/");
  if (rest.length || !owner || !repo || !isRepoName(owner) || !isRepoName(repo)) return null;
  return { owner, repo };
}

/** `owner/repo#123` → its parts, or null if any part is not safe in a path. */
export function parseLabel(pr: string): { owner: string; repo: string; number: number } | null {
  const m = /^([^/#]+)\/([^/#]+)#(\d{1,9})$/.exec(pr);
  if (!m || !isRepoName(m[1]!) || !isRepoName(m[2]!)) return null;
  const number = Number(m[3]);
  return number >= 1 ? { owner: m[1]!, repo: m[2]!, number } : null;
}
