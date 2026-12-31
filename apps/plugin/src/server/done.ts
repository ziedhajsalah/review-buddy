/** POST /api/done: the reviewer finished (verdict, note, line comments, answers). */
import { answeredFindings } from "@review-buddy/core/messages";
import type { ResolvedReview } from "@review-buddy/core/types";
import { parseDoneResult } from "@review-buddy/core/validate";
import { json } from "./responses.ts";
import type { SessionResult } from "./types.ts";

// A verdict, a note and line comments; anything larger is malformed/abusive.
const MAX_DONE_BODY = 256 * 1024;

export interface DoneHandlerOptions {
  review: ResolvedReview;
  /** Remember the result (ServerContext.onDone). May fail: the verdict still counts. */
  record?: (result: SessionResult) => void;
  /** Hand the result to whoever waits for the review. */
  finish: (result: SessionResult) => void;
}

/** The handler for one review: it accepts one verdict. */
export function doneHandler({ review, record, finish }: DoneHandlerOptions) {
  /**
   * One review, one verdict. The server keeps serving for a moment after
   * /api/done (the response has to flush, and the caller tears it down only
   * once `finish` ran), so a second tab of the same review could post again in
   * that window. The first verdict would win either way, but `record` has a
   * side effect (it stores the round), so a later verdict could rewrite or
   * clear what the first one stored. Set before anything acts on the body, so
   * the two cannot interleave.
   */
  let finished = false;

  return async (req: Request): Promise<Response> => {
    // Refused, not silently accepted: the second tab's reviewer should see
    // that their verdict did not count, rather than believe it did.
    if (finished) return json({ error: "this review was already submitted" }, 409);
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > MAX_DONE_BODY) return json({ error: "body too large" }, 413);
    // A malformed body is refused, not guessed at: the viewer shows the error
    // and the reviewer can try again, and no comment is lost. Only an empty
    // body is a plain Done.
    const text = await req.text();
    let raw: unknown = {};
    if (text.trim() !== "") {
      try {
        raw = JSON.parse(text);
      } catch {
        return json({ error: "body is not valid JSON" }, 400);
      }
    }
    const parsed = parseDoneResult(raw);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    // From here the verdict counts, so nothing else may: a malformed body is
    // not a submission, and the reviewer can try again.
    finished = true;
    const answered = answeredFindings(review.findings, parsed.value.findings);
    const result: SessionResult = {
      ...parsed.value,
      ...(answered.length > 0 ? { answered } : {}),
    };
    try {
      record?.(result);
    } catch (e) {
      // The reviewer is finished either way: losing the round memory is not a
      // reason to refuse their verdict.
      console.error(`[review-buddy] could not record this round (${String(e)}).`);
    }
    // Finish on the next tick so THIS response flushes to the client before
    // the hook tears the server down (otherwise the client sees an empty
    // reply / connection reset).
    setTimeout(() => finish(result), 50);
    return json({ ok: true });
  };
}
