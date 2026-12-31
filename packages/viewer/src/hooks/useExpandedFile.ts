import type { FileDiffMetadata } from "@pierre/diffs";
import type { ResolvedFile } from "@review-buddy/core/types";
import { useState } from "react";
import { useReviewApi } from "../api/review-api.tsx";
import { buildExpandedDiff, canExpand, requiredSides } from "../lib/expand.ts";

/** "Expand full file": fetches the file's bytes once, then switches the view. */
export function useExpandedFile(file: ResolvedFile) {
  const api = useReviewApi();
  const [expanded, setExpanded] = useState(false);
  const [expandedDiff, setExpandedDiff] = useState<FileDiffMetadata | null>(null);
  const [expandLoading, setExpandLoading] = useState(false);
  const [expandNotice, setExpandNotice] = useState<string | null>(null);

  const toggleExpand = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (expandedDiff) {
      setExpanded(true);
      return;
    }
    setExpandNotice(null);
    setExpandLoading(true);
    try {
      const req = requiredSides(file.change_type);
      // A required side that 200s with content === "" is handled below by
      // canExpand (the plan-008 "unavailable" contract). A required side that
      // REJECTS (non-2xx / network — e.g. a rename whose old_path isn't
      // allowlisted) propagates to the catch and surfaces the error string,
      // per plan 015 Step 3. Either way we never render an empty file as content.
      const [base, head] = await Promise.all([
        req.base
          ? api.getFileContent(file.old_path ?? file.path, "base").then((r) => r.content)
          : Promise.resolve(""),
        req.head
          ? api.getFileContent(file.path, "head").then((r) => r.content)
          : Promise.resolve(""),
      ]);
      if (!canExpand(file, base, head)) {
        setExpandNotice("Full file unavailable (not on disk for this review).");
        return;
      }
      setExpandedDiff(buildExpandedDiff(file, base, head));
      setExpanded(true);
    } catch (e) {
      setExpandNotice(`Full file unavailable — ${String(e)}`);
    } finally {
      setExpandLoading(false);
    }
  };

  return { expanded, expandedDiff, expandLoading, expandNotice, toggleExpand };
}
