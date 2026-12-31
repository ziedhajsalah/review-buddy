/** The page itself: the built viewer, or a placeholder when it is not built. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { isInside } from "./paths.ts";
import { placeholderHtml } from "./placeholder.ts";
import { withViewerHeaders } from "./responses.ts";

export function serveStatic(pathname: string, uiDir: string | undefined): Response {
  if (uiDir) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return new Response("Not found", { status: 404 });
    }
    const rel = pathname === "/" ? "index.html" : decoded.replace(/^\/+/, "");
    // Reject traversal before touching the filesystem.
    const safe = !rel.split("/").includes("..") && isInside(uiDir, rel);
    const file = join(uiDir, rel);
    if (safe && existsSync(file)) return withViewerHeaders(new Response(Bun.file(file)));
    // SPA fallback.
    const index = join(uiDir, "index.html");
    if (existsSync(index)) return withViewerHeaders(new Response(Bun.file(index)));
  }

  if (pathname === "/") {
    return new Response(placeholderHtml(), {
      headers: {
        "content-type": "text/html",
        "content-security-policy":
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      },
    });
  }
  return new Response("Not found", { status: 404 });
}
