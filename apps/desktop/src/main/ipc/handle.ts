import { type IpcMainInvokeEvent, ipcMain } from "electron";

type Handler = (...args: unknown[]) => unknown;

/**
 * Registers handlers that answer only our own renderer page (`isTrusted`
 * checks the sending frame's URL). Arguments are checked by the handlers.
 */
export function handle(
  channel: string,
  isTrusted: (url: string) => boolean,
  handler: Handler,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    const url = event.senderFrame?.url ?? "";
    if (!isTrusted(url)) throw new Error(`IPC from untrusted page: ${url}`);
    return handler(...args);
  });
}
