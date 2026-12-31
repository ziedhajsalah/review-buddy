/**
 * Shared review-session lifecycle: capture the authoritative diff (source B),
 * resolve the agent's narrative (source A) onto it, serve the viewer, open the
 * browser. Two entry points share this module:
 *
 *  - Claude Code: the PreToolUse hook (src/cli/index.ts) opens a session and
 *    BLOCKS on `server.done` before answering the hook event.
 *  - Other harnesses (Cursor, VS Code Copilot, Codex): the MCP server runs in
 *    standalone mode (src/mcp/server.ts) — `submit_review` itself opens a
 *    session and returns the URL, keeping the viewer alive in the MCP process.
 *
 * All progress goes to stderr: for the hook that's the transcript, for the MCP
 * server stderr is the only stream that doesn't corrupt the stdio protocol.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { buildMeta } from "@review-buddy/core/meta";
import { localGitSource } from "@review-buddy/core/node/local-source";
import { resolveReview } from "@review-buddy/core/resolve";
import type { AgentReview } from "@review-buddy/core/types";
import { config, pluginRoot } from "../runtime/index.ts";
import { openBrowser } from "./browser.ts";
import { startServer } from "./http.ts";
import { applyRound, openRounds } from "./rounds.ts";
import type { RunningServer } from "./types.ts";

function uiDir(): string | undefined {
  const root = pluginRoot();
  if (!root) return undefined;
  const dir = join(root, "ui", "dist");
  return existsSync(join(dir, "index.html")) ? dir : undefined;
}

export interface SessionOptions {
  /**
   * Remember this round, so the next submission of the same change can say
   * what moved and carry the reviewer's viewed marks over. Default: on with
   * round-trip, since a round only exists when a verdict can travel.
   */
  rounds?: boolean;
  /**
   * Show the verdict (approve / request changes) UI. Default:
   * `config.roundtrip()`. Standalone mode decides itself: blocking forces it
   * on (its whole point is returning the verdict), detached forces it off
   * (nothing can carry a verdict back).
   */
  roundtrip?: boolean;
}

/**
 * Capture + resolve + serve + open the browser. Returns the running server;
 * the caller decides whether to await `server.done` (blocking flows) or return
 * immediately (standalone detached mode). Throws on capture/resolve errors.
 */
export async function openReviewSession(
  agent: AgentReview,
  cwd: string,
  opts: SessionOptions = {},
): Promise<RunningServer> {
  // Capture the authoritative diff (source B) matching what the agent reviewed;
  // the same source then serves full-file reads (source C).
  const source = localGitSource(cwd, agent.source, config.base());
  const diff = await source.diff();
  const pr = await source.pr();
  const { review, warnings } = resolveReview(
    agent,
    diff,
    buildMeta({ generatedBy: config.model() }),
    pr,
  );
  for (const w of warnings) console.error(`[review-buddy] ${w}`);
  if (source.headRef === null) {
    console.error("[review-buddy] PR head not fetchable — full-file expansion disabled.");
  }

  // A round only exists where a verdict can travel: with no round-trip there
  // is no "request changes", so there is never a second round to compare with.
  const roundtrip = opts.roundtrip ?? config.roundtrip();
  const rounds =
    (opts.rounds ?? roundtrip) ? openRounds(cwd, agent, diff, review.findings) : undefined;
  if (rounds) applyRound(review, rounds);

  const server = startServer({
    review,
    cwd,
    source,
    uiDir: uiDir(),
    roundtrip,
    onDone: rounds?.save,
  });
  console.error(`[review-buddy] Review ready at ${server.url}`);
  if (config.noOpen()) {
    console.error(`[review-buddy] REVIEW_BUDDY_NO_OPEN set — not opening a browser.`);
  } else if (!openBrowser(server.url)) {
    console.error(`[review-buddy] Could not open a browser — open the URL above manually.`);
  }
  return server;
}
