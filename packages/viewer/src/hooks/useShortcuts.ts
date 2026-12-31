import { useEffect, useRef } from "react";
import { SHORTCUTS, type ShortcutId } from "../lib/shortcuts.ts";

function isShortcutId(id: string): id is ShortcutId {
  return Object.hasOwn(SHORTCUTS, id);
}

/** True when the event target is a field the user is typing into. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.closest("[contenteditable]") !== null;
}

/**
 * True when Enter/Space should activate the focused control, not the page
 * shortcut — the key belongs to that control.
 */
function isNativeActivationTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest("button, a[href], summary, [role='button'], [role='link']") !== null;
}

export type ShortcutHandler = {
  handler: () => void;
  /** Per-binding gate; defaults to true. */
  enabled?: boolean;
};

/**
 * Register a single document-level keydown listener for a table of bindings
 * keyed by catalog id. Resolves each id to `SHORTCUTS[id].keys` so call sites
 * never restate keys. Ignores modifier combos, typing targets (so
 * filter/verdict inputs keep their normal key behavior) and keys another
 * handler already claimed with preventDefault — e.g. Esc closing a Radix
 * dialog/popover must not also leave the chapter. Bindings are kept in
 * a ref so callers can pass an inline record (and unmemoized handlers) without
 * re-registering. Catalog ids own disjoint key sets; first match wins;
 * nothing matched ⇒ no preventDefault. Entries with `enabled: false` are skipped.
 */
export function useShortcuts(
  bindings: Partial<Record<ShortcutId, ShortcutHandler>>,
  enabled: boolean = true,
): void {
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if ((event.key === "Enter" || event.key === " ") && isNativeActivationTarget(event.target)) {
        return;
      }
      for (const id of Object.keys(bindingsRef.current)) {
        if (!isShortcutId(id)) continue;
        const binding = bindingsRef.current[id];
        if (!binding || binding.enabled === false) continue;
        if (!SHORTCUTS[id].keys.some((k) => k === event.key)) continue;
        event.preventDefault();
        binding.handler();
        return;
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
