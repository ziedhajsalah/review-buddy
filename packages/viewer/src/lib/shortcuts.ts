export type ShortcutsSurface = "overview" | "chapter";

export interface Shortcut {
  /** The `KeyboardEvent.key` value(s) that trigger it. */
  keys: readonly string[];
  /** Shown in the dialog, e.g. "j" or "→". */
  label: string;
  description: string;
  group: "Navigation" | "Files" | "Review" | "General";
  /** Surfaces whose shortcut dialog lists this binding. */
  surfaces: readonly ShortcutsSurface[];
}

export const SHORTCUTS = {
  SHOW_SHORTCUTS: {
    keys: ["?"],
    label: "?",
    description: "Show keyboard shortcuts",
    group: "General",
    surfaces: ["overview", "chapter"],
  },
  NEXT_CHAPTER: {
    keys: ["ArrowRight"],
    label: "→",
    description: "Next chapter",
    group: "Navigation",
    surfaces: ["chapter"],
  },
  PREV_CHAPTER: {
    keys: ["ArrowLeft"],
    label: "←",
    description: "Previous chapter",
    group: "Navigation",
    surfaces: ["chapter"],
  },
  BACK_TO_OVERVIEW: {
    keys: ["Escape"],
    label: "Esc",
    description: "Clear file focus, or back to overview",
    group: "Navigation",
    surfaces: ["chapter"],
  },
  NEXT_FILE: {
    keys: ["j"],
    label: "j",
    description: "Next file",
    group: "Files",
    surfaces: ["chapter"],
  },
  PREV_FILE: {
    keys: ["k"],
    label: "k",
    description: "Previous file",
    group: "Files",
    surfaces: ["chapter"],
  },
  TOGGLE_COLLAPSED: {
    keys: [";"],
    label: ";",
    description: "Collapse/expand the focused file",
    group: "Files",
    surfaces: ["chapter"],
  },
  TOGGLE_ALL_COLLAPSED: {
    keys: [":"],
    label: "⇧ ;",
    description: "Collapse/expand all files",
    group: "Files",
    surfaces: ["chapter"],
  },
  TOGGLE_VIEWED: {
    keys: ["v"],
    label: "v",
    description: "Mark the focused file viewed",
    group: "Files",
    surfaces: ["chapter"],
  },
  NEXT_FINDING: {
    keys: ["n"],
    label: "n",
    description: "Next finding with no answer",
    group: "Review",
    surfaces: ["chapter"],
  },
  PREV_FINDING: {
    keys: ["p"],
    label: "p",
    description: "Previous finding with no answer",
    group: "Review",
    surfaces: ["chapter"],
  },
  BEGIN_REVIEW: {
    keys: ["Enter"],
    label: "↵",
    description: "Begin or continue the review (overview only)",
    group: "Review",
    surfaces: ["overview"],
  },
  COPY_MARKDOWN: {
    keys: ["c"],
    label: "c",
    description: "Copy current view as Markdown",
    group: "General",
    surfaces: ["overview", "chapter"],
  },
} as const satisfies Record<string, Shortcut>;

export type ShortcutId = keyof typeof SHORTCUTS;

/** Catalog entries listed on `surface`, in catalog declaration order. */
export function shortcutsForSurface(
  surface: ShortcutsSurface,
): { id: ShortcutId; shortcut: (typeof SHORTCUTS)[ShortcutId] }[] {
  const out: { id: ShortcutId; shortcut: (typeof SHORTCUTS)[ShortcutId] }[] = [];
  for (const id of Object.keys(SHORTCUTS) as ShortcutId[]) {
    if (SHORTCUTS[id].surfaces.some((s) => s === surface)) {
      out.push({ id, shortcut: SHORTCUTS[id] });
    }
  }
  return out;
}
