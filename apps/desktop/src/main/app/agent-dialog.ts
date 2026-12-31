import { BrowserWindow, dialog } from "electron";
import type { AgentProvider } from "../agent/index.ts";

/** Settings → Choose…: a file dialog in main (the renderer never sends a path). */
export async function chooseAgentPath(provider: AgentProvider): Promise<string | undefined> {
  const options: Electron.OpenDialogOptions = {
    title: `Choose your ${provider.name} (${provider.binaryName})`,
    properties: ["openFile", "showHiddenFiles"],
    // A .cmd shim (npm on Windows) cannot be started without a shell.
    filters: process.platform === "win32" ? [provider.windowsFilter] : [],
  };
  const win = BrowserWindow.getFocusedWindow();
  const answer = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  return answer.canceled ? undefined : answer.filePaths[0];
}
