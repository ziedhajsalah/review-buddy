/** The /api/* endpoints: the review (sources A + B), file bytes (source C), Done. */
import { languageOf } from "@review-buddy/core/diff";
import { isInside } from "./paths.ts";
import { json } from "./responses.ts";
import type { ServerContext, SessionResult } from "./types.ts";

// A verdict summary is short prose; anything larger is malformed/abusive.
const MAX_DONE_BODY = 256 * 1024;

export interface ApiContext extends ServerContext {
  /**
   * Only files that are actually part of this review may be fetched via
   * /api/file-content — the tightest defense against path traversal.
   */
  allowed: ReadonlySet<string>;
  onDone: (result: SessionResult) => void;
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
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > MAX_DONE_BODY) return json({ error: "body too large" }, 413);
    let body: SessionResult = {};
    try {
      body = (await req.json()) as SessionResult;
    } catch {
      /* empty body is fine */
    }
    // Resolve on the next tick so THIS response flushes to the client
    // before the hook tears the server down (otherwise the client sees an
    // empty reply / connection reset).
    setTimeout(() => ctx.onDone(body), 50);
    return json({ ok: true });
  }
  return null;
}
