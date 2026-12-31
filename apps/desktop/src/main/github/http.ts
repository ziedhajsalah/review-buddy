/**
 * GitHub REST calls: the API's address and headers, and its errors in words.
 * `fetch` is passed in, so everything on top of this is tested without a network.
 */
import type { PrRef } from "./pr-ref.ts";

export interface GitHubDeps {
  fetch: FetchFn;
  token: () => Promise<string>;
  /** Cancels every request (the user stopped the review). */
  signal?: AbortSignal;
}

/** GETs on one repository with the app's token, and errors in words. */
export function repoCalls(ref: PrRef, deps: GitHubDeps) {
  const repoUrl = `${GITHUB_API}/repos/${ref.owner}/${ref.repo}`;
  const label = `${ref.owner}/${ref.repo}#${ref.number}`;
  const get = async (url: string, accept?: string): Promise<Response> => {
    const headers = githubHeaders(await deps.token());
    if (accept) headers.accept = accept;
    try {
      return await deps.fetch(url, { headers, signal: deps.signal });
    } catch (e) {
      throw new Error(`Could not reach GitHub (${e instanceof Error ? e.message : String(e)}).`);
    }
  };
  const fail = async (res: Response, what: string): Promise<never> => {
    const message = await errorMessage(res);
    if (res.status === 404)
      throw new Error(`${what}: not found, or the token cannot see ${label}.`);
    throw new Error(`${what}: GitHub answered ${res.status}${message ? ` (${message})` : ""}.`);
  };
  return { repoUrl, label, get, fail };
}

/** The `message` of a GitHub error answer, or "". */
export async function errorMessage(res: Response): Promise<string> {
  try {
    return errorText(await res.text());
  } catch {
    return "";
  }
}

export function errorText(body: string): string {
  try {
    const message = (JSON.parse(body) as { message?: unknown }).message;
    return typeof message === "string" ? message : "";
  } catch {
    return "";
  }
}

export const GITHUB_API = "https://api.github.com";

/** `fetch`, narrowed to what is used (main passes Electron's net.fetch). */
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Headers for every GitHub REST call made with this token. */
export function githubHeaders(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "review-buddy-desktop",
  };
}

/** Why a GitHub answer failed, in words for the user (rate limit first). */
export async function failure(
  res: Response,
  what: string,
  now: () => number = Date.now,
): Promise<string> {
  const remaining = res.headers.get("x-ratelimit-remaining");
  if ((res.status === 403 || res.status === 429) && remaining === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    const minutes = Number.isFinite(reset) ? Math.max(1, Math.ceil((reset - now()) / 60_000)) : 0;
    return `GitHub's API rate limit is used up.${minutes ? ` Try again in ${minutes} minute(s).` : ""}`;
  }
  const message = await errorMessage(res);
  return `GitHub answered ${res.status} for ${what}${message ? ` (${message})` : ""}.`;
}

export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
