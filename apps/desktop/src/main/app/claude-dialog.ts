import { BrowserWindow, dialog } from "electron";

/** Settings → Choose…: a file dialog in main (the renderer never sends a path). */
export async function chooseClaudePath(): Promise<string | undefined> {
  const options: Electron.OpenDialogOptions = {
    title: "Choose your Claude Code (claude)",
    properties: ["openFile", "showHiddenFiles"],
    // A .cmd shim (npm on Windows) cannot be started without a shell.
    filters: process.platform === "win32" ? [{ name: "Claude Code", extensions: ["exe"] }] : [],
  };
  const win = BrowserWindow.getFocusedWindow();
  const answer = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  return answer.canceled ? undefined : answer.filePaths[0];
}
