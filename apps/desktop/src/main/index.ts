/**
 * Electron main: one window that shows a review in the shared viewer.
 *
 * Security (see docs/DESIGN-desktop-app-shared-code.md §4): the renderer has
 * no Node access (contextIsolation, no nodeIntegration, sandbox) and talks to
 * main only through the preload's small IPC API. The built renderer is served
 * from app:// with the plugin viewer's CSP. Links open in the system browser;
 * the window never navigates away from the app.
 *
 * This file only starts things, in order. Services are built in app/services.ts.
 */

import { app, BrowserWindow } from "electron";
import { loadFixtureReview } from "../fixture/index.ts";
import { FIXTURE_REVIEW_KEY } from "../shared/ipc/index.ts";
import {
  agentCheck,
  appSettings,
  chooseClaudePath,
  createClaudeCode,
  createGitHubAuth,
  createGitHubPulls,
  createGitHubRepos,
  createPrClones,
  createReviewJobs,
  createReviewModels,
  createReviewPosting,
  createReviewStore,
  createWindow,
  hardenNavigation,
  hardenSessions,
  identifyApp,
  isTrustedPage,
  prCheck,
  registerAppScheme,
  serveRenderer,
} from "./app/index.ts";
import { registerClaudeIpc, registerGitHubIpc, registerReviewIpc } from "./ipc/index.ts";

registerAppScheme(); // before `ready`
hardenNavigation();

app.whenReady().then(async () => {
  if (app.commandLine.hasSwitch("agent-check")) return agentCheck();
  if (app.commandLine.hasSwitch("pr-check")) {
    return prCheck(app.commandLine.getSwitchValue("pr-check"));
  }
  identifyApp();

  const settings = appSettings();
  const github = createGitHubAuth(settings);
  const store = await createReviewStore(github);
  const fixture = await loadFixtureReview();
  for (const warning of fixture.warnings) console.warn(`[review-buddy] fixture: ${warning}`);
  store.add(FIXTURE_REVIEW_KEY, fixture.review, fixture.source);
  const repos = createGitHubRepos(settings, github);
  const claudeCode = createClaudeCode(settings);
  void claudeCode.check().then((status) => {
    const found = status.state === "ok" ? `${status.version} at ${status.path}` : status.message;
    console.log(`[review-buddy] claude code: ${status.state}: ${found}`);
  });
  const clones = createPrClones(github);
  const models = createReviewModels(settings, claudeCode);
  const jobs = createReviewJobs(store, github, repos, claudeCode, clones, models);
  const pulls = createGitHubPulls(github, store);
  // Quitting stops the reviews (and their Claude Code process).
  app.on("before-quit", () => jobs.stopAll());

  hardenSessions();
  serveRenderer();
  const posting = createReviewPosting(github, store);
  registerReviewIpc(store, jobs, clones, posting, isTrustedPage);
  registerGitHubIpc(github, repos, pulls, isTrustedPage);
  registerClaudeIpc(claudeCode, chooseClaudePath, models.catalog, models.default, isTrustedPage);
  createWindow();

  // `--review-pr=<owner/repo#123 | PR URL>`: start reviewing that PR at once.
  if (app.commandLine.hasSwitch("review-pr")) {
    try {
      jobs.start(app.commandLine.getSwitchValue("review-pr"));
    } catch (e) {
      console.error(`[review-buddy] --review-pr: ${e instanceof Error ? e.message : e}`);
    }
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
