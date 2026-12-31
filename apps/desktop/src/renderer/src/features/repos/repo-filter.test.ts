import { expect, test } from "bun:test";
import type { RepoSummary } from "../../../../shared/ipc/index.ts";
import { arrangeRepos, matchesQuery } from "./repo-filter.ts";

function repo(fullName: string, description: string | null = null): RepoSummary {
  const [owner, name] = fullName.split("/") as [string, string];
  return {
    fullName,
    owner,
    name,
    private: false,
    archived: false,
    fork: false,
    description,
    pushedAt: null,
  };
}

test("matchesQuery: every word, in the name or the description, any case", () => {
  const r = repo("octo-org/Widget-API", "Billing service");
  expect(matchesQuery(r, "widget")).toBe(true);
  expect(matchesQuery(r, "octo-org/widget")).toBe(true);
  expect(matchesQuery(r, "api billing")).toBe(true);
  expect(matchesQuery(r, "api payments")).toBe(false);
});

test("arrangeRepos: recent first, not twice, both filtered", () => {
  const all = [repo("a/one"), repo("a/two"), repo("b/three")];
  const recent = [repo("A/Two"), repo("c/elsewhere")];
  expect(arrangeRepos(all, recent, "")).toEqual({
    recent,
    others: [repo("a/one"), repo("b/three")],
  });
  expect(arrangeRepos(all, recent, " a/ ")).toEqual({
    recent: [repo("A/Two")],
    others: [repo("a/one")],
  });
  expect(arrangeRepos(all, recent, "zzz")).toEqual({ recent: [], others: [] });
});
