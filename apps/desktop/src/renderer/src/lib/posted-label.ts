import type { PostVerdict } from "../../../shared/ipc/index.ts";

/** "Approved", "Changes requested", "Commented". */
export function postedLabel(verdict: PostVerdict): string {
  return verdict === "approve"
    ? "Approved"
    : verdict === "request_changes"
      ? "Changes requested"
      : "Commented";
}
