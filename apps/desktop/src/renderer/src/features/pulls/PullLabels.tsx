import { Badge } from "@review-buddy/viewer/ui";
import type { PullLabel } from "../../../../shared/ipc/index.ts";

/** Labels shown on a row before the rest fold into "+N". */
const LABELS_SHOWN = 3;

/** A PR's labels: GitHub's color as a dot, so the text stays readable in both themes. */
export function PullLabels({ labels }: { labels: PullLabel[] }) {
  if (labels.length === 0) return null;
  const shown = labels.slice(0, LABELS_SHOWN);
  const rest = labels.slice(LABELS_SHOWN);
  return (
    <>
      {shown.map((label) => (
        <Badge
          key={label.name}
          variant="outline"
          className="max-w-40 shrink-0 gap-1 font-normal text-muted-foreground"
          title={label.description ?? label.name}
        >
          {label.color ? (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: `#${label.color}` }}
            />
          ) : null}
          <span className="truncate">{label.name}</span>
        </Badge>
      ))}
      {rest.length > 0 ? (
        <Badge
          variant="outline"
          className="shrink-0 font-normal text-muted-foreground"
          title={rest.map((label) => label.name).join(", ")}
        >
          +{rest.length}
        </Badge>
      ) : null}
    </>
  );
}
