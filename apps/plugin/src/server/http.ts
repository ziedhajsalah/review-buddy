/**
 * Local HTTP server for one review. Runs on an ephemeral port (Plannotator
 * pattern) and exposes its endpoints:
 *
 *   GET  /api/review        -> the merged ResolvedReview (sources A+B+computed)
 *   GET  /api/config        -> { roundtrip } — whether the viewer shows the verdict UI
 *   GET  /api/file-content  -> full file for expand/word-level (source C)
 *   POST /api/done          -> reviewer finished (verdict, note, line comments); unblocks the hook
 *
 * `done` resolves when the reviewer is finished, which is how the blocking
 * PreToolUse hook knows to return control to the agent.
 */
import { allowedPaths } from "@review-buddy/core/resolve";
import { type ApiContext, handleApi } from "./api.ts";
import { doneHandler } from "./done.ts";
import { refuse } from "./guard.ts";
import { serveStatic } from "./static-files.ts";
import type { RunningServer, ServerContext, SessionResult } from "./types.ts";

export function startServer(ctx: ServerContext): RunningServer {
  let resolveDone!: (r: SessionResult) => void;
  const done = new Promise<SessionResult>((res) => {
    resolveDone = res;
  });

  const api: ApiContext = {
    ...ctx,
    allowed: allowedPaths(ctx.review),
    done: doneHandler({ review: ctx.review, record: ctx.onDone, finish: resolveDone }),
  };

  const token = crypto.randomUUID();

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1", // loopback only — never exposed on the LAN
    // Max keep-alive idle (seconds). The reviewer's browser reconnects per
    // request, so this doesn't cap the (potentially multi-day) hook block; it
    // just avoids tearing down connections mid-review. NOT 0 — in Bun, 0 closes
    // idle connections immediately rather than disabling the timeout.
    idleTimeout: 240,
    async fetch(req) {
      const url = new URL(req.url);
      return (
        refuse(req, url, token) ??
        (await handleApi(req, url, api)) ??
        serveStatic(url.pathname, ctx.uiDir)
      );
    },
  });

  const port = server.port ?? 0; // assigned once listening
  return {
    port,
    token,
    url: `http://127.0.0.1:${port}/?token=${token}`,
    warnings: ctx.review.warnings,
    done,
    stop: () => {
      server.stop(); // graceful: let any in-flight response finish
      // A stopped server can never receive /api/done — settle `done` so any
      // awaiting caller unblocks. No-op when the reviewer already resolved it.
      resolveDone({ superseded: true });
    },
  };
}
