/** Who may talk to the server: only the reviewer's own browser page. */
import { createHash, timingSafeEqual } from "node:crypto";
import { json } from "./responses.ts";

const ALLOWED_HOSTS = new Set(["127.0.0.1", "localhost"]);

/** Constant-time string equality (hash first: equal length, no early exit). */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** The refusal for a request that must not be answered, or null. */
export function refuse(req: Request, url: URL, token: string): Response | null {
  // Reject non-loopback Host headers (defeats DNS rebinding: the browser
  // sends the attacker-controlled hostname, which won't be localhost).
  const host = (req.headers.get("host") ?? "").split(":")[0] ?? "";
  if (!ALLOWED_HOSTS.has(host)) {
    return json({ error: "forbidden host" }, 403);
  }

  // Sensitive data (source code, diffs) lives behind /api/* — require the
  // per-server token. Blocks a malicious local page that scans the port
  // but can't know the token, and CSRF on /api/done.
  if (url.pathname.startsWith("/api/")) {
    const supplied = req.headers.get("x-review-buddy-token") ?? url.searchParams.get("token");
    if (!supplied || !safeEqual(supplied, token)) return json({ error: "unauthorized" }, 401);
  }
  return null;
}
