/**
 * The browser tab's title for what the viewer shows, opt-in with
 * `<ReviewViewer tabTitle />` (the plugin: one review per tab, and several
 * tabs open side by side are told apart by their titles).
 */
import type { View } from "./view.ts";

export function tabTitleFor(
  prTitle: string,
  view: View,
  chapterCount: number,
  submitted: boolean,
): string {
  const title = prTitle || "Untitled review";
  if (submitted) return `Submitted · ${title}`;
  if (view.mode === "chapter") return `Ch ${view.position + 1}/${chapterCount} · ${title}`;
  return `${title} · Review Buddy`;
}
