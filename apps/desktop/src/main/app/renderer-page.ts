/**
 * Which page is ours: the built renderer on app://, or electron-vite's dev
 * server. Everything that trusts a page (IPC, navigation, events) asks here.
 */
import { app, BrowserWindow } from "electron";
import { APP_URL, isRendererUrl } from "../security/index.ts";

// electron-vite sets this for `dev`. Ignored in a packaged app, so an env var
// can never point the window at another page.
export const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;

/** The page the window loads. */
export const rendererUrl = devServerUrl ?? APP_URL;

export const isTrustedPage = (url: string) => isRendererUrl(url, devServerUrl);

/** Sends an event to our own page only, in every window. */
export function sendToRenderer(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) sendToWindow(win, channel, payload);
}

/** Sends an event to one window, if it shows our own page. */
export function sendToWindow(win: BrowserWindow, channel: string, payload: unknown): void {
  const page = win.webContents;
  if (isTrustedPage(page.getURL())) page.send(channel, payload);
}
