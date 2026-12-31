import type { BinaryStatus, ModelChoice, ProviderMetadata } from "../../shared/ipc/index.ts";
import type { ModelDefault } from "./model-default.ts";
import type { ModelCatalog } from "./models.ts";
import type { ReviewProgress, ReviewTool } from "./review-tools.ts";

export class ProviderError extends Error {
  readonly kind = "provider";
}

export interface Binary {
  path: string;
  version: string;
}

/** A provider gets only the prepared prompt and the three scoped tools. */
export interface ProviderRun {
  binary: Binary;
  choice?: ModelChoice;
  prompt: string;
  systemPrompt: string;
  tools: ReviewTool[];
  abortController: AbortController;
  onProgress(progress: ReviewProgress): void;
  /** Report the model as soon as known, before the first submission. */
  onModel(model: string): void;
}

export interface ProviderResult {
  turns?: number;
  costUsd?: number;
  error?: string;
  errorKind?: "provider" | "agent";
}

export interface AgentCheckResult {
  ok: boolean;
  answer?: string;
  model?: string;
  durationMs: number;
  error?: string;
}

export interface AgentProvider extends ProviderMetadata {
  /** Absent when reviews always use the CLI's defaults. */
  models?: {
    catalog: Pick<ModelCatalog, "known" | "list">;
    default: ModelDefault;
  };
  /** Windows supports native executables only. */
  windowsFilter: { name: string; extensions: ["exe"] };
  status(): Promise<BinaryStatus>;
  check(): Promise<BinaryStatus>;
  choose(path: string | undefined): Promise<BinaryStatus>;
  ready(): Promise<Binary>;
  runReview(run: ProviderRun): Promise<ProviderResult>;
  runCheck(binary: Binary): Promise<AgentCheckResult>;
}
