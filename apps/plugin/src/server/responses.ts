/** The headers every answer of the viewer server has. */
import { VIEWER_CSP } from "@review-buddy/core/viewer-csp";

export function withViewerHeaders(res: Response): Response {
  res.headers.set("content-security-policy", VIEWER_CSP);
  res.headers.set("x-content-type-options", "nosniff");
  res.headers.set("referrer-policy", "no-referrer");
  return res;
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
