/**
 * What the viewer and its hosts say to each other, whatever the transport: the
 * plugin's HTTP server and the desktop app's IPC both answer with these types.
 * What the reviewer sends back is `DoneResult`, in types.ts.
 */

/** Which version of a file: before the change, or after it. */
export type FileSide = "base" | "head";

/** Full file bytes (source C). */
export interface FileContent {
  path: string;
  side: FileSide;
  language: string;
  /** "" means unavailable. */
  content: string;
}

export interface ViewerConfig {
  /** Show the verdict UI: the answer goes back to the agent. */
  roundtrip: boolean;
}
