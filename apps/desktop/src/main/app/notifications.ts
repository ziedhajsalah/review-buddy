import { BrowserWindow, Notification } from "electron";
import { IPC, type ReviewJobStatus } from "../../shared/ipc/index.ts";
import { jobNotice } from "./job-notice.ts";
import { sendToWindow } from "./renderer-page.ts";
import { createWindow } from "./window.ts";

/** Shown notifications, until closed: one garbage-collected early loses its click. */
const notifications = new Set<Notification>();

/**
 * A review ended while the app was in the background: say so. A click brings
 * the window back and shows that review (the renderer picks the saved review
 * once the job list has dropped the job).
 */
export function notifyJobEnded(status: ReviewJobStatus): void {
  const notice = jobNotice(status);
  if (!notice || BrowserWindow.getFocusedWindow() || !Notification.isSupported()) return;
  const notification = new Notification(notice);
  notifications.add(notification);
  notification.on("close", () => notifications.delete(notification));
  notification.on("click", () => {
    notifications.delete(notification);
    const win = BrowserWindow.getAllWindows()[0];
    // No window (macOS keeps the app open): a new one, told which job.
    if (!win) {
      createWindow(status.id);
      return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    sendToWindow(win, IPC.openReviewJob, status);
  });
  notification.show();
}
