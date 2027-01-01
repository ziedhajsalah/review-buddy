/**
 * Builds main's services from Electron: the only place that gives them the
 * real network, folders and secret storage. The services themselves know
 * nothing about Electron, so they are tested with bun.
 */
import { join } from "node:path";
import { app, net, safeStorage } from "electron";
import {
  ANTIGRAVITY_MIN_VERSION,
  AntigravityProvider,
  ClaudeProvider,
  CodexProvider,
  ProviderRegistry,
} from "../agent/index.ts";
import {
  findGh,
  findGits,
  GitHubAuth,
  GitHubPulls,
  GitHubRepos,
  ghAuthToken,
  PrClones,
  parsePrArg,
  prFileReader,
  ReviewPosting,
  TokenStore,
} from "../github/index.ts";
import { ReviewCache, ReviewStore } from "../reviews/index.ts";
import { SettingsFile } from "../settings/index.ts";
import { claudeModelStorage } from "./models.ts";

/** Chromium's network stack: honors the system proxy settings. */
export const netFetch = (url: string, init?: RequestInit): Promise<Response> =>
  net.fetch(url, init);

/** Small app settings (never secrets) in the userData folder. */
export function appSettings(): SettingsFile {
  return new SettingsFile(join(app.getPath("userData"), "settings.json"));
}

/** The app's GitHub login (US-10). The token lives here, in main, only. */
export function createGitHubAuth(settings: SettingsFile): GitHubAuth {
  return new GitHubAuth({
    fetch: netFetch,
    store: new TokenStore(join(app.getPath("userData"), "github-token"), safeStorage),
    ghDisabled: {
      get: async () => (await settings.read()).ghDisabled === true,
      set: (ghDisabled) => settings.update({ ghDisabled }),
    },
    ghToken: () => ghAuthToken(),
    ghInstalled: () => findGh() !== null,
  });
}

/** The login's repositories and the recently used ones (US-13). */
export function createGitHubRepos(settings: SettingsFile, github: GitHubAuth): GitHubRepos {
  return new GitHubRepos({
    fetch: netFetch,
    auth: github,
    recent: {
      get: async () => recentList((await settings.read()).recentRepos),
      update: (change) =>
        settings.update((current) => ({ recentRepos: change(recentList(current.recentRepos)) })),
    },
  });
}

function recentList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** A repository's open PRs, each with the review the app has for it (US-14). */
export function createGitHubPulls(github: GitHubAuth, store: ReviewStore): GitHubPulls {
  return new GitHubPulls({
    fetch: netFetch,
    auth: github,
    reviewOf: (label) => store.newestFor(label),
  });
}

/** Posting a review to GitHub (US-20), with the app's login. */
export function createReviewPosting(github: GitHubAuth, store: ReviewStore): ReviewPosting {
  return new ReviewPosting({ fetch: netFetch, auth: github, store });
}

/** Local copies of repositories, for PRs too large for the API (US-19). */
export function createPrClones(github: GitHubAuth): PrClones {
  return new PrClones({
    dir: join(app.getPath("userData"), "clones"),
    git: () => findGits(),
    token: () => github.token(),
  });
}

/**
 * The reviews main serves (US-16): this run's, and the saved ones in
 * `<userData>/reviews`, whose file reads go to GitHub at the saved SHAs.
 */
export async function createReviewStore(github: GitHubAuth): Promise<ReviewStore> {
  const cache = new ReviewCache(join(app.getPath("userData"), "reviews"));
  await cache.load();
  return new ReviewStore({
    cache,
    reopen: (saved) => {
      const files = new Map(saved.files.map((f) => [f.path, f]));
      return {
        fileContent: prFileReader(
          parsePrArg(saved.pr),
          { headSha: saved.headSha, baseSha: saved.baseSha },
          async () => files,
          { fetch: netFetch, token: () => github.token() },
        ),
      };
    },
    log: (line) => console.warn(`[review-buddy] reviews: ${line}`),
  });
}

/** Only installed adapters are selectable. Never substitute one for a missing provider. */
export function createProviders(settings: SettingsFile) {
  const clientApp = `review-buddy-desktop/${app.getVersion()}`;
  const claude = new ClaudeProvider(
    {
      minVersion: __CLAUDE_CODE_MIN_VERSION__,
      chosen: settings.providerPath("claude"),
      modelStorage: claudeModelStorage(settings),
    },
    clientApp,
    () => import("@anthropic-ai/claude-agent-sdk"),
  );
  const antigravity = new AntigravityProvider(
    {
      minVersion: ANTIGRAVITY_MIN_VERSION,
      chosen: settings.providerPath("antigravity"),
    },
    clientApp,
  );
  const codex = new CodexProvider(settings.providerPath("codex"));
  return ProviderRegistry.load([claude, codex, antigravity], settings);
}
