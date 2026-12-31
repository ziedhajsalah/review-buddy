/** The message of a rejected IPC call, without Electron's wrapper text. */
export function ipcErrorMessage(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
