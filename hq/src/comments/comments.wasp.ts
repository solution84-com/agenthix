import { action, query, type Spec } from "@wasp.sh/spec";
import { getFileComments, getComment } from "./reading" with { type: "ref" };
import { getMessageComments } from "./chips" with { type: "ref" };
import { getCommentSendWhere } from "./sendWhere" with { type: "ref" };
import {
  addComment as addFileComment, editComment as editFileComment, deleteComment as deleteFileComment,
  resolveComment as resolveFileComment, replyToComment as replyToFileComment,
  editCommentReply as editFileCommentReply, deleteCommentReply as deleteFileCommentReply,
} from "./writing" with { type: "ref" };

const READS = ["Comment", "CommentReply", "CommentSend", "Conversation", "ConversationChannel", "ConversationArtefact", "ConversationAttachment", "Project"] as const;

// Comments on a part of a file or an artefact (adr-0205). Named apart from a task's
// discussion comments (`addComment` there), which are another feature.
export const commentsSpec: Spec = [
  query(getFileComments, { entities: [...READS] }),
  query(getComment, { entities: [...READS] }),
  query(getMessageComments, { entities: [...READS, "ConversationMessage" as const] }),
  query(getCommentSendWhere, { entities: [...READS, "ConversationMember" as const] }),
  action(addFileComment, { entities: [...READS] }),
  action(editFileComment, { entities: [...READS] }),
  action(deleteFileComment, { entities: [...READS] }),
  action(resolveFileComment, { entities: [...READS] }),
  action(replyToFileComment, { entities: [...READS] }),
  action(editFileCommentReply, { entities: [...READS] }),
  action(deleteFileCommentReply, { entities: [...READS] }),
];
