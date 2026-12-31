import type { ReviewDataSource } from "@review-buddy/core/source";
import type { AnsweredFinding, DoneResult, ResolvedReview } from "@review-buddy/core/types";

export interface ServerContext {
  review: ResolvedReview;
  /** Repo root — /api/file-content paths must resolve inside it. */
  cwd: string;
  /** Serves /api/file-content (source C) for allowlisted paths. */
  source: Pick<ReviewDataSource, "fileContent">;
  /** Directory of the built React UI (ui/dist). Falls back to a placeholder. */
  uiDir?: string;
  /** Show the verdict UI (approve / request changes), via /api/config. */
  roundtrip?: boolean;
  /**
   * Called once with what the reviewer sent, before `done` resolves: how the
   * round store records this round (session.ts). A callback keeps the server
   * transport-only: it never touches the filesystem for it. A failure here
   * does not cost the review.
   */
  onDone?: (result: SessionResult) => void;
}

/** How a review ended: the reviewer's answer, or a newer review took its place. */
export interface SessionResult extends DoneResult {
  /**
   * `findings` (answers by id) joined onto the review this server served, so
   * the agent is told the tool's own location and title for each one. Joined
   * here because this is where the resolved review is: the browser never sends
   * a finding's text back. Empty when nothing was answered.
   */
  answered?: AnsweredFinding[];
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
