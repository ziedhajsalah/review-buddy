/** What the operating system shows for the app: its icon, its name on the taskbar. */
import { app } from "electron";
// `?asset` copies the file into out/ and resolves to its path there, so the
// icon travels with the `files: out/**` the installers ship.
import appIcon from "../../../build/icon.png?asset";

export { appIcon };

// Keep in step with `appId` in electron-builder.yml.
const APP_ID = "dev.review-buddy.desktop";

export function identifyApp(): void {
  // `dev` runs Electron's own bundle, whose Info.plist icon is Electron's; a
  // packaged app has its icon.icns, so only dev needs this.
  if (process.platform === "darwin" && !app.isPackaged) app.dock?.setIcon(appIcon);
  // Windows groups and labels a window on the taskbar by its AppUserModelID,
  // and names toast notifications by it; without this it is Electron's.
  if (process.platform === "win32") app.setAppUserModelId(APP_ID);
}
