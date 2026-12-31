import type { RepoSummary } from "../../../../shared/ipc/index.ts";

/** Every word of the query is in the full name or the description. */
export function matchesQuery(repo: RepoSummary, query: string): boolean {
  const text = `${repo.fullName} ${repo.description ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The recently used repos first, then the rest (without them), both filtered. */
export function arrangeRepos(
  repos: RepoSummary[],
  recent: RepoSummary[],
  query: string,
): { recent: RepoSummary[]; others: RepoSummary[] } {
  const q = query.trim();
  const keep = (r: RepoSummary) => q === "" || matchesQuery(r, q);
  const recentNames = new Set(recent.map((r) => r.fullName.toLowerCase()));
  return {
    recent: recent.filter(keep),
    others: repos.filter((r) => !recentNames.has(r.fullName.toLowerCase()) && keep(r)),
  };
}
