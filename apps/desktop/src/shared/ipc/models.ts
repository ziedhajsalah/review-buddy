/** What reviews run on: the model and the thinking effort (US-22). */
import type { ProviderId } from "./agent.ts";

/**
 * How much thinking the model puts into a review (the supported effort
 * levels). Named here, not imported from the SDK: the renderer must not pull
 * the SDK into its graph.
 */
export type ReviewEffort = "low" | "medium" | "high" | "xhigh" | "max";

/**
 * What a review runs on: a model (an alias like "opus", or a full id) and an
 * effort level. An absent field means the provider's own default.
 */
export interface ModelChoice {
  model?: string;
  effort?: ReviewEffort;
}

/**
 * A model offered by the selected provider. `value` is what a review is
 * started with, so a saved alias ("opus") follows model upgrades.
 */
export interface ModelOption {
  value: string;
  displayName: string;
  description?: string;
  /** The wire id `value` resolves to, for matching a saved full id. */
  resolvedModel?: string;
  supportsEffort?: boolean;
  supportedEffortLevels?: ReviewEffort[];
}

/** The model list, or the static fallback when the provider could not be asked. */
export interface ModelList {
  models: ModelOption[];
  /** The provider default is separate because each picker has a default option. */
  defaultModel?: ModelOption;
  /** The list is the built-in fallback, not what this account offers. */
  fallback: boolean;
  /** Why the real list is missing (for "fallback"). */
  error?: string;
}

/** The models this account can use, and the default choice. */
export interface ModelsBridge {
  /** The models this account can review with (`refresh`: ask the provider again). */
  models(id: ProviderId, refresh?: boolean): Promise<ModelList>;
  /** The model and effort reviews use unless a run overrides them. */
  choice(id: ProviderId): Promise<ModelChoice>;
  /** Sets that default; answers with what was kept. */
  setChoice(id: ProviderId, choice: ModelChoice): Promise<ModelChoice>;
}
