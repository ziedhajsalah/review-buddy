/** The /api/* endpoints: the review (sources A + B), file bytes (source C), Done. */
import { languageOf } from "@review-buddy/core/diff";
import { isInside } from "./paths.ts";
import { json } from "./responses.ts";
import type { ServerContext } from "./types.ts";

export interface ApiContext extends Omit<ServerContext, "onDone"> {
  /**
   * Only files that are actually part of this review may be fetched via
   * /api/file-content — the tightest defense against path traversal.
   */
  allowed: ReadonlySet<string>;
  /** Answers POST /api/done. */
  done: (req: Request) => Promise<Response>;
}

/** Answers an API request (already checked by the guard); null if it is not one. */
export async function handleApi(req: Request, url: URL, ctx: ApiContext): Promise<Response | null> {
  const { pathname } = url;

  if (pathname === "/api/review") {
    return json(ctx.review);
  }

  if (pathname === "/api/config") {
    return json({ roundtrip: ctx.roundtrip ?? false });
  }

  if (pathname === "/api/file-content") {
    const path = url.searchParams.get("path");
    const side = url.searchParams.get("side") === "base" ? "base" : "head";
    if (!path) return json({ error: "missing ?path" }, 400);
    // Allowlist (review files only) + containment guard against traversal.
    if (!ctx.allowed.has(path)) return json({ error: "unknown path" }, 403);
    if (!isInside(ctx.cwd, path)) return json({ error: "path outside repo" }, 400);
    const content = await ctx.source.fileContent(path, side);
    return json({ path, side, language: languageOf(path), content });
  }

  if (pathname === "/api/done" && req.method === "POST") {
    return ctx.done(req);
  }
  return null;
}
