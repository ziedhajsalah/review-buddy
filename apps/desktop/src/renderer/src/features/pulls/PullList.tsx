import { Button } from "@review-buddy/viewer/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  GitHubBridge,
  GitHubListError,
  PullPage,
  PullSummary,
  RepoSummary,
  ReviewJobStatus,
} from "../../../../shared/ipc/index.ts";
import { ipcErrorMessage } from "../../lib/ipc-error.ts";
import { PullRow } from "./PullRow.tsx";
import { pullState } from "./pull-state.ts";

type ListState =
  | { kind: "loading" }
  | { kind: "error"; reason: GitHubListError["reason"]; error: string }
  | {
      kind: "ready";
      pulls: PullSummary[];
      page: number;
      hasMore: boolean;
      more?: "loading" | { error: string };
    };

/**
 * The open PRs of one repository (US-14), most recently updated first: size,
 * draft flag, and what the app has for each (a review, up to date or not; a
 * job in progress; a failure). Reviews start for one PR or for the selected
 * ones; they run one after another.
 */
export function PullList({
  bridge,
  repo,
  jobs,
  onReview,
  onOpenReview,
  onFollow,
  onStop,
  onSignedOut,
  onOpenSettings,
  onBack,
  blocked,
}: {
  bridge: GitHubBridge;
  repo: RepoSummary;
  jobs: ReviewJobStatus[];
  /** Why no review can run (no usable Claude Code, US-21): Review buttons are off. */
  blocked?: string;
  /**
   * Starts reviews of these PRs (`fresh`: run Claude even if the head has a
   * saved review); resolves with what went wrong, if anything.
   */
  onReview: (numbers: number[], follow: boolean, fresh?: boolean) => Promise<string | undefined>;
  onOpenReview: (review: {
    reviewKey: string;
    pr: string;
    outdated: boolean;
    doneAt?: string;
  }) => void;
  onFollow: (jobId: number) => void;
  onStop: (jobId: number) => void;
  onSignedOut: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
}) {
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [startError, setStartError] = useState<string | undefined>();
  const loadId = useRef(0);
  const signedOut = useRef(onSignedOut);
  signedOut.current = onSignedOut;

  const fetchPage = useCallback(
    (page: number): Promise<PullPage | GitHubListError> =>
      bridge
        .pulls(repo.fullName, page)
        .catch(
          (e): GitHubListError => ({ ok: false, reason: "failed", error: ipcErrorMessage(e) }),
        ),
    [bridge, repo.fullName],
  );

  const failed = useCallback((result: GitHubListError) => {
    setState({ kind: "error", reason: result.reason, error: result.error });
    if (result.reason !== "failed") signedOut.current();
  }, []);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    setState({ kind: "loading" });
    const result = await fetchPage(1);
    if (id !== loadId.current) return;
    if (!result.ok) return failed(result);
    setState({ kind: "ready", pulls: result.pulls, page: 1, hasMore: result.hasMore });
  }, [fetchPage, failed]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (state.kind !== "ready" || state.more === "loading") return;
    const id = loadId.current;
    setState({ ...state, more: "loading" });
    const result = await fetchPage(state.page + 1);
    if (id !== loadId.current) return;
    if (!result.ok) {
      if (result.reason !== "failed") return failed(result);
      return setState((s) => (s.kind === "ready" ? { ...s, more: { error: result.error } } : s));
    }
    setState((s) => {
      if (s.kind !== "ready") return s;
      const seen = new Set(s.pulls.map((p) => p.number));
      return {
        ...s,
        pulls: [...s.pulls, ...result.pulls.filter((p) => !seen.has(p.number))],
        page: result.page,
        hasMore: result.hasMore,
        more: undefined,
      };
    });
  };

  const review = async (numbers: number[], follow: boolean, fresh = false) => {
    setStartError(await onReview(numbers, follow, fresh));
    setSelected(new Set());
  };

  const toggle = (n: number) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(n)) next.add(n);
      return next;
    });

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <Button variant="ghost" size="sm" className="-ml-3 mb-2" onClick={onBack}>
        ← Repositories
      </Button>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        {/* One line of inline spans, so the heading's accessible name stays
            exactly "owner/name": block children would have it read as
            "owner/ name", which is not what it was. */}
        <h1 className="min-w-0 truncate font-serif text-[2rem] font-normal leading-none">
          <span className="text-muted-foreground">{repo.fullName.split("/")[0]}/</span>
          {repo.fullName.split("/").slice(1).join("/")}
        </h1>
        <span className="text-sm text-muted-foreground">Open pull requests</span>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={state.kind === "loading"}
          onClick={() => void load()}
        >
          Refresh
        </Button>
        <Button
          size="sm"
          disabled={selected.size === 0 || !!blocked}
          title={blocked}
          onClick={() => void review([...selected], false)}
        >
          {selected.size > 0 ? `Review selected (${selected.size})` : "Review selected"}
        </Button>
      </div>
      {startError ? (
        <p role="alert" className="mb-3 whitespace-pre-wrap text-sm text-destructive">
          {startError}
        </p>
      ) : null}
      {state.kind === "loading" ? (
        <p className="text-sm text-muted-foreground">Loading the pull requests…</p>
      ) : state.kind === "error" ? (
        <div className="space-y-3 text-sm">
          <p role="alert" className="text-destructive">
            {state.error}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void load()}>
              Try again
            </Button>
            {state.reason !== "failed" ? (
              <Button onClick={onOpenSettings}>Open GitHub settings</Button>
            ) : null}
          </div>
        </div>
      ) : state.pulls.length === 0 ? (
        <p className="text-sm text-muted-foreground">No open pull requests.</p>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {state.pulls.map((pull) => (
              <PullRow
                key={pull.number}
                pull={pull}
                row={pullState(repo.fullName, pull, jobs)}
                selected={selected.has(pull.number)}
                onToggle={() => toggle(pull.number)}
                onReview={(fresh) => void review([pull.number], true, fresh)}
                blocked={blocked}
                onOpenReview={onOpenReview}
                onFollow={onFollow}
                onStop={onStop}
              />
            ))}
          </ul>
          {state.hasMore ? (
            <div className="flex items-center gap-3 text-sm">
              <Button
                variant="outline"
                disabled={state.more === "loading"}
                onClick={() => void loadMore()}
              >
                {state.more === "loading" ? "Loading…" : "Load more"}
              </Button>
              {typeof state.more === "object" ? (
                <span role="alert" className="text-destructive">
                  {state.more.error}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
