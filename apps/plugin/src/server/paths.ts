import { resolve, sep } from "node:path";

/** True iff `rel` resolves lexically inside `root` (blocks `..` only; does not dereference symlinks — link escape is guarded at read time in fileContent). */
export function isInside(root: string, rel: string): boolean {
  const r = resolve(root);
  const t = resolve(root, rel);
  return t === r || t.startsWith(r + sep);
}
