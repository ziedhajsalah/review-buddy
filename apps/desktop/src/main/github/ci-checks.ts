/**
 * CI of a commit, over GitHub's REST API. Fail-open: a token without the
 * checks permission, or GitHub down, only hides the row.
 */
import { checksFromRest, ciMetadata } from "@review-buddy/core/checks";

/** Pages of CI read per list (100 each): a commit with more is marked incomplete. */
const MAX_CI_PAGES = 10;

interface CiList {
  items: unknown[];
  complete: boolean;
}

/**
 * The check runs and commit statuses of the commit at `commitUrl`, as PR
 * metadata. Both lists are paged; a page that fails, or more pages than we
 * read, marks the evidence incomplete instead of passing a part off as the whole.
 */
export async function readCi(
  get: (url: string) => Promise<Response>,
  commitUrl: string,
): Promise<ReturnType<typeof ciMetadata>> {
  const [runs, statuses] = await Promise.all([
    allPages(get, `${commitUrl}/check-runs`, "check_runs"),
    allPages(get, `${commitUrl}/status`, "statuses"),
  ]);
  const checks = checksFromRest(
    runs && { check_runs: runs.items },
    statuses && { statuses: statuses.items },
  );
  return ciMetadata(checks, !runs?.complete || !statuses?.complete);
}

async function allPages(
  get: (url: string) => Promise<Response>,
  url: string,
  key: "check_runs" | "statuses",
): Promise<CiList | undefined> {
  const items: unknown[] = [];
  for (let page = 1; page <= MAX_CI_PAGES; page++) {
    let body: unknown;
    let link = "";
    try {
      const res = await get(`${url}?per_page=100&page=${page}`);
      link = res.headers.get("link") ?? "";
      body = res.ok ? await res.json() : undefined;
    } catch {
      body = undefined;
    }
    const list = (body as Record<string, unknown> | undefined)?.[key];
    if (!Array.isArray(list)) return page === 1 ? undefined : { items, complete: false };
    items.push(...list);
    // GitHub sends rel="next" while more pages exist.
    if (!/rel="next"/.test(link)) return { items, complete: true };
  }
  return { items, complete: false };
}
