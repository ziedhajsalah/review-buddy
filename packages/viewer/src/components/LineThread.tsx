import type { FindingAnswer, FindingDecision, ResolvedFinding } from "@review-buddy/core/types";
import type { CommentEditor } from "../hooks/useCommentEditor.ts";
import type { LineComment, LineRange } from "../lib/comments.ts";
import { type MoveMark, markId } from "../lib/moves.ts";
import { FindingCard } from "./Finding.tsx";
import { CommentCard, CommentForm, CommentThread } from "./LineComments.tsx";
import { MoveNote } from "./MoveNote.tsx";

/** What shows under one line of a diff: moves, findings, comments, and a new comment's form. */
export function LineThread({
  position,
  moves,
  findings,
  comments,
  answerOf,
  editor,
  onAdd,
  onEdit,
  onDelete,
  onAnswerFinding,
  onClearFindingAnswer,
  onOpenMove,
}: {
  /** The line's `positionKey`. */
  position: string;
  moves?: readonly MoveMark[];
  findings?: readonly ResolvedFinding[];
  comments?: readonly LineComment[];
  answerOf: ReadonlyMap<string, FindingAnswer>;
  editor: CommentEditor;
  onAdd: (range: LineRange, body: string) => void;
  onEdit: (id: string, body: string) => void;
  onDelete: (id: string) => void;
  onAnswerFinding?: (id: string, decision: FindingDecision, reason?: string) => void;
  onClearFindingAnswer?: (id: string) => void;
  onOpenMove?: (mark: MoveMark) => void;
}) {
  const draft = editor.drafts[position];
  return (
    <CommentThread>
      {moves?.map((mark) => (
        <MoveNote key={markId(mark)} mark={mark} onOpen={onOpenMove} />
      ))}
      {findings?.map((f) => (
        <FindingCard
          key={f.id}
          finding={f}
          answer={answerOf.get(f.id)}
          onAnswer={onAnswerFinding}
          onClearAnswer={onClearFindingAnswer}
        />
      ))}
      {comments?.map((c) => {
        const edit = editor.edits[c.id];
        return (
          <div key={c.id} data-comment-id={c.id}>
            {edit === undefined ? (
              <CommentCard
                comment={c}
                onEdit={() => editor.openEdit(c.id, c.body)}
                onDelete={() => {
                  onDelete(c.id);
                  editor.closeEdit(c.id);
                }}
              />
            ) : (
              <CommentForm
                range={c}
                value={edit}
                onChange={(text) => editor.setEditText(c.id, text)}
                onSave={() => {
                  onEdit(c.id, edit.trim());
                  editor.closeEdit(c.id);
                }}
                onCancel={() => editor.closeEdit(c.id)}
                saveLabel="Save"
                autoFocus={editor.focusKey === `edit:${c.id}`}
              />
            )}
          </div>
        );
      })}
      {draft && (
        <CommentForm
          range={draft.range}
          value={draft.text}
          onChange={(text) => editor.setDraftText(position, text)}
          onSave={() => {
            onAdd(draft.range, draft.text.trim());
            editor.closeDraft(position);
          }}
          onCancel={() => editor.closeDraft(position)}
          saveLabel="Comment"
          autoFocus={editor.focusKey === `draft:${position}`}
        />
      )}
    </CommentThread>
  );
}
