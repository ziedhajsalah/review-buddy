/** Rounds of one change: what the last review of it left, and what this one leaves. */
import { parseDiff } from "@review-buddy/core/diff";
import { repoToplevel } from "@review-buddy/core/node/git";
import {
  type FindingIdentity,
  fileFingerprints,
  findingIdentities,
  nextRoundState,
  type RememberedFinding,
  roundInfo,
  sharesAnyPath,
  withoutDismissed,
} from "@review-buddy/core/rounds";
import type {
  AgentReview,
  ResolvedFinding,
  ResolvedReview,
  RoundInfo,
} from "@review-buddy/core/types";
import { config } from "../runtime/index.ts";
import { cleanupRounds, roundStore } from "./round-store.ts";
import type { SessionResult } from "./types.ts";

/**
 * The round this review is, and how to record it when the reviewer finishes.
 *  *
 * The diff is parsed a second time here (resolveReview parses it too): string
 * work in microseconds, in exchange for resolution and rounds not having to
 * share an intermediate shape.
 */
export function openRounds(
  cwd: string,
  agent: AgentReview,
  diff: string,
  findings?: readonly ResolvedFinding[],
): {
  info?: RoundInfo;
  identities: FindingIdentity[];
  memory: RememberedFinding[];
  save: (result: SessionResult) => void;
} {
  // Keyed by the repository, not by where the agent happened to run: the hook
  // passes its own cwd, so two directories of one repo would otherwise be two
  // chains and a re-review from a subdirectory would start over at round 1.
  const dir = config.roundsDir();
  const store = roundStore(dir, repoToplevel(cwd) ?? cwd, agent.source);
  cleanupRounds(dir);
  const parsed = parseDiff(diff);
  const current = fileFingerprints(parsed);
  const identities = findingIdentities(findings, parsed);
  let previous = store.read();
  // A worktree review has no ref, so all of them in one repo share this file.
  // A diff that shares no path with the last round is another change: it
  // starts over at round 1 (its "request changes" overwrites the old state).
  const worktree = (agent.source?.type ?? "worktree") === "worktree";
  if (previous && worktree && !sharesAnyPath(previous, current)) previous = undefined;
  const info = roundInfo(previous, current);
  return {
    info,
    identities,
    memory: previous?.findingMemory ?? [],
    /**
     * "Request changes" starts another round, so the state is written; an
     * approval ends the chain, so it is cleared. A Done with no verdict (no
     * round-trip) is an approval too — nothing goes back to the agent.
     */
    save(result) {
      if (result.verdict !== "request_changes") return store.clear();
      store.write(
        nextRoundState(
          info,
          current,
          {
            viewed: result.viewed,
            comments: result.comments,
            dismissed: result.findings?.filter((a) => a.decision === "dismiss").map((a) => a.id),
            identities,
          },
          previous,
        ),
      );
    },
  };
}

/**
 * Put the round on the review. "No repeats": a finding the reviewer dismissed
 * in an earlier round is not shown again, even if the agent raises it again;
 * the round says how many were left out.
 */
export function applyRound(
  review: ResolvedReview,
  rounds: {
    info?: RoundInfo;
    identities: readonly FindingIdentity[];
    memory: readonly RememberedFinding[];
  },
): void {
  if (!rounds.info) return;
  const { findings, hidden } = withoutDismissed(review.findings, rounds.identities, rounds.memory);
  if (findings.length > 0) review.findings = findings;
  else delete review.findings;
  review.round = hidden > 0 ? { ...rounds.info, hiddenFindings: hidden } : rounds.info;
  console.error(`[review-buddy] Round ${rounds.info.number} of this change.`);
  if (hidden > 0) {
    console.error(`[review-buddy] ${hidden} finding(s) dismissed in an earlier round not shown.`);
  }
}
