import { clearReviewFileState } from "@review-buddy/viewer";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AgentStatus,
  type DesktopBridge,
  FIXTURE_REVIEW_KEY,
  type GitHubStatus,
  type ModelChoice,
  type RepoSummary,
  type ReviewJobStatus,
} from "../../../shared/ipc/index.ts";
import { PullList } from "../features/pulls/index.ts";
import { RepoList } from "../features/repos/index.ts";
import { RunPanel } from "../features/review-run/index.ts";
import {
  AgentSettings,
  agentBlocked,
  GitHubSettings,
  LocalCopies,
  SavedReviews,
} from "../features/settings/index.ts";
import { ipcErrorMessage } from "../lib/ipc-error.ts";
import { useModels } from "../model-choice/index.ts";
import { BlockedBanner } from "./BlockedBanner.tsx";
import { jobToFollow, viewForEndedJob } from "./open-job.ts";
import { ReviewPane } from "./ReviewPane.tsx";
import { TopBar } from "./TopBar.tsx";
import { useReviewDone } from "./useReviewDone.ts";
import type { Screen, TabScreen, View } from "./view.ts";

/**
 * The app shell: a thin bar with tabs above the current screen. The app
 * opens on the repository list (US-13); picking a repository opens its PR
 * list (US-14), where reviews start. The review tab shows the review or job
 * being followed, or the sample review. The viewer is unmounted on the other
 * screens, so its keyboard shortcuts never see typing in their forms. The
 * repository and PR lists stay mounted (hidden), so they keep their pages.
 */
export function App({ bridge }: { bridge: DesktopBridge }) {
  const [screen, setScreen] = useState<Screen>("repos");
  // Where the settings' "Back" goes.
  const [back, setBack] = useState<TabScreen>("repos");
  const [github, setGitHub] = useState<GitHubStatus | null>(null);
  const [repo, setRepo] = useState<RepoSummary | null>(null);
  // Counts changes to saved reviews (Done, delete): the PR list reloads after one.
  const [savedChanges, setSavedChanges] = useState(0);
  const [jobs, setJobs] = useState<ReviewJobStatus[]>([]);
  const [view, setView] = useState<View>({ kind: "sample" });
  const [startError, setStartError] = useState<string | undefined>();
  // The registered providers (US-21); null until main's first check is back.
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const blocked = agentBlocked(agent);
  // The models reviews can run on, and the default choice (US-22).
  const active = agent?.providers.find((p) => p.id === agent.activeProvider);
  const models = useModels(bridge.agent, active);
  // What the reviews started from the PR list run on; empty: that default.
  const [override, setOverride] = useState<ModelChoice>({});

  const refreshGitHub = useCallback(() => {
    bridge.github.status().then(setGitHub, () => {});
  }, [bridge]);

  useEffect(() => {
    refreshGitHub();
    // A review started with --review-pr (or before a reload) is followed;
    // a window opened by a notification click follows that review's job.
    bridge.review.jobs().then(
      (found) => {
        setJobs(found);
        const follow = jobToFollow(found, location.search);
        if (follow) {
          setView({ kind: "job", id: follow.id });
          setScreen("review");
        }
      },
      () => {},
    );
  }, [bridge, refreshGitHub]);

  // Main sends the job list on every change (US-15): no polling.
  useEffect(() => bridge.review.onJobs(setJobs), [bridge]);

  // A click on the notification that a review ended shows that review.
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  useEffect(
    () =>
      bridge.review.onOpenJob((ended) => {
        const next = viewForEndedJob(jobsRef.current, ended);
        if (!next) return;
        setView(next);
        setScreen("review");
      }),
    [bridge],
  );

  // Read the newest binary status after a provider failure.
  const providerFailures = jobs.filter((j) => j.errorKind === "provider").length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new "provider" failure reads it again
  useEffect(() => {
    bridge.agent.status().then(setAgent, () => {});
  }, [bridge, providerFailures]);

  const job = view.kind === "job" ? jobs.find((j) => j.id === view.id) : undefined;
  // The repository a review opened last: main marked it used (US-13).
  const lastOpened = jobs.filter((j) => j.headSha).at(-1);
  const reviewKey =
    view.kind === "review"
      ? view.reviewKey
      : job?.state === "done"
        ? job.reviewKey!
        : FIXTURE_REVIEW_KEY;
  const savedChanged = useCallback(() => setSavedChanges((n) => n + 1), []);
  const { api, doneAt, forget } = useReviewDone(bridge.review, reviewKey, view, savedChanged);
  const reviewTab = view.kind === "review" ? view.pr : (job?.pr ?? "Sample review");

  /**
   * Queues reviews; `follow` shows the first one; `fresh` runs the agent even if
   * a review of the PR's head is saved; `choice` overrides the default model
   * and effort for these reviews (US-22). Resolves with the errors, if any.
   */
  const startReviews = async (
    prs: string[],
    follow: boolean,
    fresh = false,
    choice?: ModelChoice,
  ) => {
    const errors: string[] = [];
    let first: ReviewJobStatus | undefined;
    const options = { ...(fresh ? { fresh } : {}), ...choice };
    for (const pr of prs) {
      try {
        const started = await bridge.review.start(
          pr,
          Object.keys(options).length ? options : undefined,
        );
        first ??= started;
      } catch (e) {
        errors.push(ipcErrorMessage(e));
      }
    }
    setJobs(await bridge.review.jobs().catch(() => jobs));
    if (follow && first) {
      setView({ kind: "job", id: first.id });
      setScreen("review");
    }
    return errors.length ? errors.join("\n") : undefined;
  };

  const startFromBar = async (value: string) => {
    const error = await startReviews([value], true);
    setStartError(error);
    return !error;
  };

  const stopJob = (id: number) => {
    bridge.review.stop(id).then(setJobs, () => {});
  };

  /** Saved reviews were deleted: nothing may show them any more. */
  const savedDeleted = (deleted: string[]) => {
    // Their viewed / collapsed state goes too.
    for (const key of deleted) clearReviewFileState(key);
    if (view.kind === "review" && deleted.includes(view.reviewKey)) setView({ kind: "sample" });
    forget(deleted);
    savedChanged();
  };

  const openRepo = (chosen: RepoSummary) => {
    setRepo(chosen);
    setScreen("pulls");
  };

  const openSettings = () => {
    if (screen !== "settings") setBack(screen);
    setScreen("settings");
  };

  return (
    <div className="flex h-full flex-col">
      <TopBar
        screen={screen}
        repoName={repo?.fullName}
        reviewTab={reviewTab}
        github={github}
        blocked={blocked}
        startError={startError}
        onScreen={setScreen}
        onStart={startFromBar}
        onToggleSettings={() => (screen === "settings" ? setScreen(back) : openSettings())}
      />
      {blocked && screen !== "settings" ? (
        <BlockedBanner
          providerName={active?.name ?? agent?.activeProvider}
          reason={blocked}
          onOpenSettings={openSettings}
        />
      ) : null}
      {/* `relative`: absolutely positioned content (such as `sr-only` text)
          scrolls with this area instead of making the whole page taller. */}
      <main className="relative min-h-0 flex-1 overflow-auto">
        <div hidden={screen !== "repos"}>
          <RepoList
            bridge={bridge.github}
            github={github}
            lastUsed={lastOpened?.pr.split("#")[0]}
            lastUsedJob={lastOpened?.id}
            onChoose={openRepo}
            onSignedOut={refreshGitHub}
            onOpenSettings={openSettings}
            onSample={() => {
              setView({ kind: "sample" });
              setScreen("review");
            }}
          />
        </div>
        <div hidden={screen !== "pulls"}>
          {repo ? (
            <PullList
              key={`${repo.fullName}:${savedChanges}`}
              bridge={bridge.github}
              repo={repo}
              jobs={jobs}
              viewer={github?.login}
              blocked={blocked}
              models={models}
              override={override}
              onOverride={setOverride}
              onReview={(numbers, follow, fresh, choice) =>
                startReviews(
                  numbers.map((n) => `${repo.fullName}#${n}`),
                  follow,
                  fresh,
                  choice,
                )
              }
              onOpenReview={(review) => {
                setView({ kind: "review", ...review });
                setScreen("review");
              }}
              onFollow={(id) => {
                setView({ kind: "job", id });
                setScreen("review");
              }}
              onStop={stopJob}
              onSignedOut={refreshGitHub}
              onOpenSettings={openSettings}
              onBack={() => setScreen("repos")}
            />
          ) : null}
        </div>
        {screen === "settings" ? (
          <GitHubSettings
            bridge={bridge.github}
            status={github}
            onStatus={setGitHub}
            onClose={() => setScreen(back)}
          >
            <AgentSettings
              bridge={bridge.agent}
              agent={agent}
              onStatus={(next) => {
                if (agent?.activeProvider !== next.activeProvider) setOverride({});
                setAgent(next);
              }}
              models={models}
            />
            <SavedReviews bridge={bridge.review} onDeleted={savedDeleted} />
            <LocalCopies bridge={bridge.review} />
          </GitHubSettings>
        ) : screen !== "review" ? null : job && job.state !== "done" ? (
          <RunPanel
            status={job}
            ahead={jobs.filter((j) => j.state === "queued" && j.id < job.id).length}
            onStop={() => stopJob(job.id)}
            // Reuse the override only with its original provider.
            onRetry={() =>
              void startReviews(
                [job.pr],
                true,
                false,
                job.providerId === active?.id ? job.requested : undefined,
              ).then(setStartError)
            }
            retryBlocked={blocked}
            onDismiss={() => setView({ kind: "sample" })}
          />
        ) : (
          <ReviewPane
            bridge={bridge.review}
            api={api}
            view={view}
            reviewKey={reviewKey}
            pr={reviewTab}
            doneAt={doneAt}
            github={github}
            blocked={blocked}
            onReviewAgain={(pr) => void startReviews([pr], true)}
            onPosted={savedChanged}
            onSignedOut={refreshGitHub}
          />
        )}
      </main>
    </div>
  );
}
