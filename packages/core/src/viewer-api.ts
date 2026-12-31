/**
 * What the viewer and its hosts say to each other, whatever the transport: the
 * plugin's HTTP server and the desktop app's IPC both answer with these types.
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

/** The reviewer is finished: just Done, or a verdict when round-trip is on. */
export interface DoneResult {
  /** Absent: treated as approve (fail-open). */
  verdict?: "approve" | "request_changes";
  /** The reviewer's overall note (Markdown). */
  summary?: string;
}

export interface ViewerConfig {
  /** Show the verdict UI: the answer goes back to the agent. */
  roundtrip: boolean;
}
