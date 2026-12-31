import { Button } from "@review-buddy/viewer/ui";

/** Why no review can run (no usable provider, US-21), with the way to fix it. */
export function BlockedBanner({
  providerName,
  reason,
  onOpenSettings,
}: {
  providerName?: string;
  reason: string;
  onOpenSettings: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex shrink-0 items-center gap-3 border-b border-rb-focus-border bg-rb-focus-bg px-5 py-2.5 text-sm text-rb-focus-fg"
    >
      <span className="min-w-0 flex-1">
        <span className="font-semibold">Reviews cannot run.</span> {reason}
      </span>
      <Button size="sm" variant="outline" onClick={onOpenSettings}>
        {providerName ?? "Review agent"} settings
      </Button>
    </div>
  );
}
