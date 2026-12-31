/** Where the user is: the screen, and what the review tab shows. */

export type Screen = "repos" | "pulls" | "review" | "settings";

/** The screens with a tab. */
export type TabScreen = Exclude<Screen, "settings">;

/** What the review tab shows. */
export type View =
  | { kind: "sample" }
  /** A job: its progress, its failure, or its review once done. */
  | { kind: "job"; id: number }
  /**
   * A review opened from the PR list; `outdated` if the PR moved on since,
   * `doneAt` if the reviewer pressed Done.
   */
  | { kind: "review"; reviewKey: string; pr: string; outdated?: boolean; doneAt?: string };
