/** Serves the built renderer from app:// with the viewer's CSP, and locks down its session. */
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { protocol, session } from "electron";
import { APP_HOST, APP_SCHEME, appFilePath, rendererCsp } from "../security/index.ts";
import { devServerUrl } from "./renderer-page.ts";

const rendererDir = join(import.meta.dirname, "../renderer");

// The Vite build emits only these (the viewer's icons are inline SVG; its
// self-hosted woff2 faces are emitted as files, being over the inline limit).
const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
};

/**
 * Must run before `ready`. "standard" + "secure" give app:// a real origin, so
 * CSP 'self', ES module scripts and module workers work as on https.
 */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** Serves the built renderer (out/renderer) on app://renderer/ with the CSP. */
export function serveRenderer(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    const file = url.host === APP_HOST ? appFilePath(rendererDir, url.pathname) : null;
    if (!file) return new Response("Not found", { status: 404 });
    try {
      return new Response(await readFile(file), {
        headers: {
          "content-type": MIME[extname(file)] ?? "application/octet-stream",
          "content-security-policy": rendererCsp(false),
          "x-content-type-options": "nosniff",
        },
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

export function hardenSessions(): void {
  // Only the clipboard write behind "copy" buttons; no camera, notifications, …
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === "clipboard-sanitized-write");
  });
  if (devServerUrl) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "Content-Security-Policy": [rendererCsp(true)],
        },
      });
    });
  }
}
