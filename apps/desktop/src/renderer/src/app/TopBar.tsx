import { Button } from "@review-buddy/viewer/ui";
import type { GitHubStatus } from "../../../shared/ipc/index.ts";
import { PrForm } from "../features/review-run/index.ts";
import type { Screen, TabScreen } from "./view.ts";

/** The thin bar above every screen: tabs, the "review this PR" box, the GitHub login. */
export function TopBar({
  screen,
  repoName,
  reviewTab,
  github,
  blocked,
  startError,
  onScreen,
  onStart,
  onToggleSettings,
}: {
  screen: Screen;
  /** The chosen repository; its PR list has a tab. */
  repoName: string | undefined;
  /** What the review tab is called. */
  reviewTab: string;
  github: GitHubStatus | null;
  /** Why no review can run. */
  blocked: string | undefined;
  startError: string | undefined;
  onScreen: (screen: TabScreen) => void;
  onStart: (pr: string) => Promise<boolean>;
  onToggleSettings: () => void;
}) {
  const tab = (to: TabScreen, label: string) => (
    <Button
      variant={screen === to ? "default" : "ghost"}
      size="sm"
      aria-current={screen === to ? "page" : undefined}
      className="min-w-0 max-w-64 rounded-md text-xs"
      title={label}
      onClick={() => onScreen(to)}
    >
      <span className="truncate">{label}</span>
    </Button>
  );

  return (
    <header className="flex h-13 shrink-0 items-center gap-4 border-b bg-card px-5">
      <span className="flex shrink-0 items-center gap-2.5 text-sm font-semibold">
        {/* The mark: three diff rules, the first one in the accent. */}
        <span aria-hidden className="flex flex-col gap-[2px]">
          <span className="block h-[2px] w-3.5 rounded-sm bg-primary" />
          <span className="block h-[2px] w-2.5 rounded-sm bg-muted-foreground" />
          <span className="block h-[2px] w-3.5 rounded-sm bg-muted-foreground" />
        </span>
        Review Buddy
      </span>
      <nav className="flex min-w-0 items-center gap-0.5 rounded-lg border bg-secondary p-[3px]">
        {tab("repos", "Repositories")}
        {repoName ? tab("pulls", repoName) : null}
        {tab("review", reviewTab)}
      </nav>
      <PrForm onStart={onStart} blocked={blocked} />
      {startError ? (
        <span role="alert" className="min-w-0 truncate text-xs text-destructive">
          {startError}
        </span>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        className="ml-auto rounded-full text-xs font-normal"
        onClick={onToggleSettings}
      >
        {github === null
          ? "GitHub…"
          : github.signedIn
            ? `GitHub: @${github.login}`
            : "Connect GitHub"}
      </Button>
    </header>
  );
}
