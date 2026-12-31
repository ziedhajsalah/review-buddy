/**
 * Which screen the viewer shows: the overview or one chapter. An app that
 * shows one review per page (the plugin) can keep it in the URL hash, so a
 * reload stays on the chapter and the browser's Back / Forward move between
 * the screens: `#/chapter/3` is the third chapter, anything else the overview.
 */
export type View = { mode: "overview" } | { mode: "chapter"; position: number };

export const OVERVIEW: View = { mode: "overview" };
const CHAPTER_HASH = /^#\/chapter\/([1-9]\d{0,3})$/;

export function viewFromHash(hash: string): View {
  const match = CHAPTER_HASH.exec(hash);
  return match ? { mode: "chapter", position: Number(match[1]) - 1 } : OVERVIEW;
}

export function hashOfView(view: View): string {
  return view.mode === "chapter" ? `#/chapter/${view.position + 1}` : "";
}
