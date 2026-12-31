/** What reviews run on: the model and the thinking effort (US-22). */

/**
 * How much thinking Claude puts into a review (the Agent SDK's effort
 * levels). Named here, not imported from the SDK: the renderer must not pull
 * the SDK into its graph.
 */
export type ReviewEffort = "low" | "medium" | "high" | "xhigh" | "max";

/**
 * What a review runs on: a model (an alias like "opus", or a full id) and an
 * effort level. An absent field means Claude Code's own default.
 */
export interface ModelChoice {
  model?: string;
  effort?: ReviewEffort;
}

/**
 * A model the installed Claude Code offers this account, as the pickers show
 * it. From the Agent SDK's `supportedModels()`; `value` is what a review is
 * started with, so a saved alias ("opus") follows model upgrades.
 */
export interface ClaudeModelOption {
  value: string;
  displayName: string;
  description?: string;
  /** The wire id `value` resolves to, for matching a saved full id. */
  resolvedModel?: string;
  supportsEffort?: boolean;
  supportedEffortLevels?: ReviewEffort[];
}

/** The model list, or the static fallback when Claude could not be asked. */
export interface ClaudeModelCatalog {
  models: ClaudeModelOption[];
  /**
   * Claude Code's own default, when it named one ("Default (recommended)" —
   * Opus 5.5 on 2026-10-28). It is not in `models`: the pickers have their own
   * "Claude Code's default" option, and use this to say which model that is.
   */
  defaultModel?: ClaudeModelOption;
  /** The list is the built-in fallback, not what this account offers. */
  fallback: boolean;
  /** Why the real list is missing (for "fallback"). */
  error?: string;
}

/** The models this account can use, and the default choice. */
export interface ModelsBridge {
  /** The models this account can review with (`refresh`: ask Claude again). */
  models(refresh?: boolean): Promise<ClaudeModelCatalog>;
  /** The model and effort reviews use unless a run overrides them. */
  choice(): Promise<ModelChoice>;
  /** Sets that default; answers with what was kept. */
  setChoice(choice: ModelChoice): Promise<ModelChoice>;
}
