import { Button } from "@review-buddy/viewer/ui";
import { useEffect } from "react";
import { ModelChoiceFields, type Models } from "../../model-choice/index.ts";

/** The model and effort every review runs on by default (US-22). */
export function ModelSettings({ models }: { models: Models }) {
  // The model list is asked for when this card is first shown.
  const { ensure } = models;
  useEffect(ensure, [ensure]);
  return (
    <div className="space-y-3 border-t pt-4">
      <div>
        <p className="font-medium">Model and thinking</p>
        <p className="text-muted-foreground">
          What reviews run on, unless a review is started with another choice. "Claude Code's
          default" is Claude Code's own, not what you set in the CLI: reviews read none of your
          settings files.
        </p>
      </div>
      <ModelChoiceFields
        models={models.models}
        value={models.choice}
        onChange={models.setChoice}
        disabled={models.loading}
        defaultModelLabel={
          models.defaultModel
            ? `Claude Code's default (${models.defaultModel.displayName})`
            : "Claude Code's default"
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          disabled={models.busy}
          onClick={models.reload}
          title="Ask your Claude Code which models this account can use"
        >
          {models.busy ? "Asking Claude…" : "Refresh models"}
        </Button>
        {models.fallback && !models.busy ? (
          <span className="min-w-0 text-muted-foreground">
            Claude Code could not list the models
            {models.fallbackError ? `: ${models.fallbackError}` : "."} These are the usual names; a
            model this account does not have fails when a review starts.
          </span>
        ) : null}
      </div>
    </div>
  );
}
