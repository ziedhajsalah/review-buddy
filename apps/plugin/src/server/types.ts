import type { ReviewDataSource } from "@review-buddy/core/source";
import type { ResolvedReview } from "@review-buddy/core/types";
import type { DoneResult } from "@review-buddy/core/viewer-api";

export interface ServerContext {
  review: ResolvedReview;
  /** Repo root — /api/file-content paths must resolve inside it. */
  cwd: string;
  /** Serves /api/file-content (source C) for allowlisted paths. */
  source: Pick<ReviewDataSource, "fileContent">;
  /** Directory of the built React UI (ui/dist). Falls back to a placeholder. */
  uiDir?: string;
  /** Phase 2 spike: REVIEW_BUDDY_ROUNDTRIP — exposes the verdict UI via /api/config. */
  roundtrip?: boolean;
}

/** How a review ended: the reviewer's answer, or a newer review took its place. */
export interface SessionResult extends DoneResult {
  /** True when the server was stopped before the reviewer finished (e.g. a
   *  newer review superseded it) — `stop()` settles `done` with this so
   *  awaiting callers never hang on a server that can't receive /api/done. */
  superseded?: boolean;
}

export interface RunningServer {
  port: number;
  /** Per-server secret required on every /api/* request (in the browser URL). */
  token: string;
  /** Browser URL, loopback + token: http://127.0.0.1:<port>/?token=<token> */
  url: string;
  /**
   * Resolution notes from `ctx.review.warnings` — the agent-feedback channel
   * (same list the viewer renders). Callers use this so they don't re-resolve.
   */
  warnings: readonly string[];
  done: Promise<SessionResult>;
  stop: () => void;
}
