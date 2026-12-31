/** The app's window, and where its links go: the system browser, never the window. */
import { join } from "node:path";
import { app, BrowserWindow, shell } from "electron";
import { isExternalWebUrl } from "../security/index.ts";
import { appIcon } from "./identity.ts";
import { pageUrlForJob } from "./job-notice.ts";
import { isTrustedPage, rendererUrl } from "./renderer-page.ts";

function openExternal(url: string): void {
  if (isExternalWebUrl(url)) void shell.openExternal(url);
}

/** Links open in the system browser; the window never leaves our page. */
export function hardenNavigation(): void {
  app.on("web-contents-created", (_event, contents) => {
    // target=_blank links and window.open: system browser, never a new window.
    contents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: "deny" };
    });
    contents.on("will-navigate", (event, url) => {
      if (isTrustedPage(url)) return;
      event.preventDefault();
      openExternal(url);
    });
    contents.on("will-attach-webview", (event) => event.preventDefault());
  });
}

/** `openJob`: the page follows that job (see pageUrlForJob), not the newest. */
export function createWindow(openJob?: number): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    title: "Review Buddy",
    // macOS takes the window icon from the bundle; Windows and Linux take it
    // from the window itself (`dev` would otherwise fall back to the icon in
    // Electron's own electron.exe).
    ...(process.platform === "darwin" ? {} : { icon: appIcon }),
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once("ready-to-show", () => win.show());
  void win.loadURL(openJob === undefined ? rendererUrl : pageUrlForJob(rendererUrl, openJob));
  return win;
}
