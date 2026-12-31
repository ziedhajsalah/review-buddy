import { type DesktopBridge } from "../../shared/ipc/index.ts";

declare global {
  interface Window {
    /** Exposed by the preload script (src/preload/index.ts). */
    reviewBuddy: DesktopBridge;
  }
}
