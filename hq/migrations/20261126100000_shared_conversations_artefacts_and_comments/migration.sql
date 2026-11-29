-- ── conversation source places and channels
-- DropIndex
DROP INDEX "ConversationMessage_conversationId_seq_key";

-- AlterTable
ALTER TABLE "ConversationMessage" ADD COLUMN     "channelId" TEXT,
ADD COLUMN     "sourcePlaces" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "ConversationSegment" ADD COLUMN     "channelId" TEXT,
ADD COLUMN     "sourcePlaces" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Operation" ADD COLUMN     "channelId" TEXT,
ADD COLUMN     "sourcePlaces" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "ConversationChannel" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT,

    CONSTRAINT "ConversationChannel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationChannel_place_idx" ON "ConversationChannel"("place");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationChannel_conversationId_place_key" ON "ConversationChannel"("conversationId", "place");

-- CreateIndex
CREATE INDEX "ConversationMessage_conversationId_seq_idx" ON "ConversationMessage"("conversationId", "seq");

-- CreateIndex
CREATE INDEX "ConversationMessage_sourcePlaces_idx" ON "ConversationMessage" USING GIN ("sourcePlaces");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationMessage_conversationId_channelId_seq_key" ON "ConversationMessage"("conversationId", "channelId", "seq");

-- CreateIndex
CREATE INDEX "ConversationSegment_sourcePlaces_idx" ON "ConversationSegment" USING GIN ("sourcePlaces");

-- CreateIndex
CREATE INDEX "Operation_sourcePlaces_idx" ON "Operation" USING GIN ("sourcePlaces");

-- AddForeignKey
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ConversationChannel"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ConversationChannel"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationSegment" ADD CONSTRAINT "ConversationSegment_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ConversationChannel"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationChannel" ADD CONSTRAINT "ConversationChannel_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The main conversation's numbers stay unique: a null channel is never equal to another, so the unique above does
-- not cover it. Prisma's schema cannot express a partial index; keep this one when a later diff offers to drop it.
CREATE UNIQUE INDEX "ConversationMessage_main_seq_key" ON "ConversationMessage" ("conversationId", "seq") WHERE "channelId" IS NULL;

-- Backfill: every record takes the place its content came from. The channel stays empty: no channel exists yet.
-- An operation: the boundary it was admitted in, else its conversation's home.
UPDATE "Operation" o SET "sourcePlaces" = ARRAY[
  CASE
    WHEN o."boundaryType"::text = 'project' AND o."boundaryId" IS NOT NULL THEN 'project:' || o."boundaryId"
    WHEN o."boundaryType"::text = 'user' AND o."boundaryId" IS NOT NULL THEN 'person:' || o."boundaryId"
    WHEN c."home" = 'PERSON' THEN 'person:' || c."openedById"
    ELSE 'project:' || c."projectId"
  END]
FROM "Conversation" c
WHERE c."id" = o."conversationId"
  AND (o."boundaryId" IS NOT NULL OR c."home" = 'PERSON' OR c."projectId" IS NOT NULL);

-- A message about an operation: that operation's places.
UPDATE "ConversationMessage" m SET "sourcePlaces" = o."sourcePlaces"
FROM "Operation" o
WHERE m."operationId" = o."id";

-- Every other message: its conversation's home.
UPDATE "ConversationMessage" m SET "sourcePlaces" = ARRAY[
  CASE WHEN c."home" = 'PERSON' THEN 'person:' || c."openedById" ELSE 'project:' || c."projectId" END]
FROM "Conversation" c
WHERE c."id" = m."conversationId"
  AND cardinality(m."sourcePlaces") = 0
  AND (c."home" = 'PERSON' OR c."projectId" IS NOT NULL);

-- A summary segment: the places of the messages it folds.
UPDATE "ConversationSegment" s SET "sourcePlaces" = COALESCE((
  SELECT array_agg(DISTINCT p ORDER BY p)
  FROM "ConversationMessage" m, unnest(m."sourcePlaces") AS p
  WHERE m."conversationId" = s."conversationId" AND m."seq" BETWEEN s."firstSeq" AND s."lastSeq"
), ARRAY[]::TEXT[]);


-- ── conversation attachments and task files
-- DropForeignKey
ALTER TABLE "TaskAttachment" DROP CONSTRAINT "TaskAttachment_taskId_fkey";

-- DropTable
DROP TABLE "TaskAttachment";

-- CreateTable
CREATE TABLE "ConversationAttachment" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "sourcePlace" TEXT,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "addedById" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "messageId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "ConversationAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationAttachment_conversationId_messageId_idx" ON "ConversationAttachment"("conversationId", "messageId");

-- CreateIndex
CREATE INDEX "ConversationAttachment_messageId_idx" ON "ConversationAttachment"("messageId");

-- CreateIndex
CREATE INDEX "ConversationAttachment_addedById_idx" ON "ConversationAttachment"("addedById");

-- CreateIndex
CREATE INDEX "ConversationAttachment_sourcePlace_idx" ON "ConversationAttachment"("sourcePlace");

-- AddForeignKey
ALTER TABLE "ConversationAttachment" ADD CONSTRAINT "ConversationAttachment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAttachment" ADD CONSTRAINT "ConversationAttachment_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAttachment" ADD CONSTRAINT "ConversationAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ConversationMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- ── conversation artefacts
-- CreateTable
CREATE TABLE "ConversationArtefact" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "channelId" TEXT,
    "sourcePlaces" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entry" TEXT NOT NULL,
    "madeByAgentId" TEXT,
    "madeInPlace" TEXT NOT NULL,
    "madeForUserId" TEXT,
    "contentId" TEXT,
    "files" JSONB NOT NULL DEFAULT '[]',
    "shownAfterSeq" INTEGER,
    "firstShownAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationArtefact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationArtefact_conversationId_createdAt_idx" ON "ConversationArtefact"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationArtefact_deletedAt_idx" ON "ConversationArtefact"("deletedAt");

-- CreateIndex
CREATE INDEX "ConversationArtefact_sourcePlaces_idx" ON "ConversationArtefact" USING GIN ("sourcePlaces");

-- AddForeignKey
ALTER TABLE "ConversationArtefact" ADD CONSTRAINT "ConversationArtefact_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationArtefact" ADD CONSTRAINT "ConversationArtefact_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ConversationChannel"("id") ON DELETE NO ACTION ON UPDATE CASCADE;



-- ── comments
-- CreateTable
CREATE TABLE "Comment" (
    "id" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "file" JSONB NOT NULL,
    "artefactId" TEXT,
    "attachmentId" TEXT,
    "sourcePlace" TEXT,
    "conversationId" TEXT,
    "channelId" TEXT,
    "byId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "part" TEXT NOT NULL,
    "fromPage" BOOLEAN NOT NULL DEFAULT false,
    "fileFingerprint" TEXT,
    "fileVersion" TEXT,
    "versions" JSONB,
    "says" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'open',
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "missingSince" TIMESTAMP(3),
    "editedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentReply" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "byUserId" TEXT,
    "byAgentId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "says" TEXT NOT NULL,
    "writtenInConversationId" TEXT,
    "writtenInChannelId" TEXT,
    "sentToConversationId" TEXT,
    "sentToChannelId" TEXT,
    "readPlaces" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "movedFrom" TEXT,
    "runId" TEXT,
    "callKey" TEXT,
    "editedAt" TIMESTAMP(3),

    CONSTRAINT "CommentReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentSend" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "channelId" TEXT,
    "messageId" TEXT NOT NULL,
    "byId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replyId" TEXT,

    CONSTRAINT "CommentSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Comment_fileKey_state_idx" ON "Comment"("fileKey", "state");

-- CreateIndex
CREATE INDEX "Comment_sourcePlace_idx" ON "Comment"("sourcePlace");

-- CreateIndex
CREATE INDEX "Comment_conversationId_idx" ON "Comment"("conversationId");

-- CreateIndex
CREATE INDEX "Comment_state_resolvedAt_idx" ON "Comment"("state", "resolvedAt");

-- CreateIndex
CREATE INDEX "Comment_missingSince_idx" ON "Comment"("missingSince");

-- CreateIndex
CREATE INDEX "CommentReply_commentId_at_idx" ON "CommentReply"("commentId", "at");

-- CreateIndex
CREATE INDEX "CommentReply_readPlaces_idx" ON "CommentReply" USING GIN ("readPlaces");

-- CreateIndex
CREATE UNIQUE INDEX "CommentReply_commentId_runId_callKey_key" ON "CommentReply"("commentId", "runId", "callKey");

-- CreateIndex
CREATE INDEX "CommentSend_commentId_idx" ON "CommentSend"("commentId");

-- CreateIndex
CREATE INDEX "CommentSend_conversationId_idx" ON "CommentSend"("conversationId");

-- CreateIndex
CREATE INDEX "CommentSend_messageId_idx" ON "CommentSend"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "CommentSend_commentId_messageId_key" ON "CommentSend"("commentId", "messageId");

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_artefactId_fkey" FOREIGN KEY ("artefactId") REFERENCES "ConversationArtefact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "ConversationAttachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ConversationChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReply" ADD CONSTRAINT "CommentReply_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReply" ADD CONSTRAINT "CommentReply_byUserId_fkey" FOREIGN KEY ("byUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReply" ADD CONSTRAINT "CommentReply_writtenInConversationId_fkey" FOREIGN KEY ("writtenInConversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReply" ADD CONSTRAINT "CommentReply_writtenInChannelId_fkey" FOREIGN KEY ("writtenInChannelId") REFERENCES "ConversationChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReply" ADD CONSTRAINT "CommentReply_sentToConversationId_fkey" FOREIGN KEY ("sentToConversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReply" ADD CONSTRAINT "CommentReply_sentToChannelId_fkey" FOREIGN KEY ("sentToChannelId") REFERENCES "ConversationChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentSend" ADD CONSTRAINT "CommentSend_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentSend" ADD CONSTRAINT "CommentSend_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentSend" ADD CONSTRAINT "CommentSend_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ConversationChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentSend" ADD CONSTRAINT "CommentSend_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ConversationMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentSend" ADD CONSTRAINT "CommentSend_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentSend" ADD CONSTRAINT "CommentSend_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "CommentReply"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- ── conversation members
-- CreateEnum
CREATE TYPE "ConversationMemberRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateTable
CREATE TABLE "ConversationMember" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "personId" TEXT,
    "agentId" TEXT,
    "role" "ConversationMemberRole" NOT NULL DEFAULT 'MEMBER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "addedById" TEXT,
    "modelPick" TEXT,
    "modelPickProviderId" TEXT,

    CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationMember_personId_idx" ON "ConversationMember"("personId");

-- CreateIndex
CREATE INDEX "ConversationMember_agentId_idx" ON "ConversationMember"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationMember_conversationId_personId_key" ON "ConversationMember"("conversationId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationMember_conversationId_agentId_key" ON "ConversationMember"("conversationId", "agentId");

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_personId_fkey" FOREIGN KEY ("personId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Added by hand: exactly one of a person and an agent, and an agent is never an admin (Prisma cannot say either).
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_one_of_check" CHECK (("personId" IS NULL) <> ("agentId" IS NULL));
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_agent_role_check" CHECK ("agentId" IS NULL OR "role" = 'MEMBER');

-- Carry existing conversations forward: the opener of every conversation homed in a person's space or a project
-- becomes its first member and its admin, joined when the conversation was made. A task's conversation has no
-- member rows: its readers are its project's.
INSERT INTO "ConversationMember" ("id", "conversationId", "personId", "role", "joinedAt", "addedById")
SELECT gen_random_uuid()::text, c."id", c."openedById", 'ADMIN'::"ConversationMemberRole", c."createdAt", c."openedById"
FROM "Conversation" c
JOIN "User" u ON u."id" = c."openedById"
WHERE c."home" IN ('PERSON', 'PROJECT');


-- ── conversation reader last read at
-- AlterTable
ALTER TABLE "ConversationReader" ADD COLUMN     "lastReadAt" TIMESTAMP(3);


-- ── conversation answers
-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "agentsAnswerOnlyWhenMentioned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "organisationModelsNotedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ConversationFloor" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "actingUserId" TEXT NOT NULL,
    "channelId" TEXT,
    "inputIds" TEXT[],
    "queuedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationFloor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationFloor_conversationId_createdAt_idx" ON "ConversationFloor"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "ConversationFloor" ADD CONSTRAINT "ConversationFloor_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationFloor" ADD CONSTRAINT "ConversationFloor_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill: with shared conversations on, a conversation's own model is no longer read; each person's pick is.
-- The model a conversation answers on today becomes its opener's own pick, so nobody is moved to Automatic.
UPDATE "ConversationMember" m
SET "modelPick" = c."talkingModel", "modelPickProviderId" = c."talkingProviderId"
FROM "Conversation" c
WHERE m."conversationId" = c."id"
  AND m."personId" = c."openedById"
  AND m."role" = 'ADMIN'
  AND c."home" IN ('PERSON', 'PROJECT')
  AND c."talkingModel" IS NOT NULL
  AND m."modelPick" IS NULL;


-- ── one behaviour carry forward
-- Shared conversations, artefacts, attachments and comments are the one behaviour: their feature flags are gone.
-- No table or column changes. Rows written while a flag was off are carried forward to what the one behaviour reads.
-- Every statement keeps every row and can be run again.

-- 1. A conversation of a person or a project is read through its member rows. The members migration gave every
--    conversation its opener's admin row; this repeats it for any conversation that still has no person's row.
INSERT INTO "ConversationMember" ("id", "conversationId", "personId", "role", "joinedAt", "addedById")
SELECT gen_random_uuid()::text, c."id", c."openedById", 'ADMIN'::"ConversationMemberRole", c."createdAt", c."openedById"
FROM "Conversation" c
JOIN "User" u ON u."id" = c."openedById"
WHERE c."home" IN ('PERSON', 'PROJECT')
  AND NOT EXISTS (
    SELECT 1 FROM "ConversationMember" m WHERE m."conversationId" = c."id" AND m."personId" IS NOT NULL
  );

-- 2. The model a conversation fixed while shared conversations were off becomes its opener's own pick, as the
--    answers migration did for the conversations that existed then. A pick already made is kept.
UPDATE "ConversationMember" m
SET "modelPick" = c."talkingModel", "modelPickProviderId" = c."talkingProviderId"
FROM "Conversation" c
WHERE m."conversationId" = c."id" AND m."personId" = c."openedById" AND m."role" = 'ADMIN'
  AND c."home" IN ('PERSON', 'PROJECT') AND c."talkingModel" IS NOT NULL AND m."modelPick" IS NULL;

-- 3. An organisation's stored switches for the five flags that no longer exist are taken off its record.
UPDATE "Org"
SET "featureSwitches" = "featureSwitches" - 'attachments' - 'artefacts' - 'comments' - 'sharedConversations' - 'agentConversations'
WHERE jsonb_typeof("featureSwitches") = 'object'
  AND "featureSwitches" ?| ARRAY['attachments', 'artefacts', 'comments', 'sharedConversations', 'agentConversations'];


-- ── worker per part
-- A conversation's standing worker serves one part: its slot gains the channel its work's records go to (null: the
-- main conversation). Every existing session reads as the main conversation's; none is changed or removed, and a
-- session that ever served another part is never reused (decided in code). No foreign key: a channel's removal must
-- not turn its worker into the main conversation's.

-- DropIndex
DROP INDEX "AgentSession_conversationId_primaryOwnerType_primaryOwnerId_key";

-- AlterTable
ALTER TABLE "AgentSession" ADD COLUMN     "workerChannelId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "AgentSession_conversationId_primaryOwnerType_primaryOwnerId_key" ON "AgentSession"("conversationId", "primaryOwnerType", "primaryOwnerId", "userId", "primaryWorkspaceId", "workerChannelId", "workerGeneration");


-- ── usage purpose lead
-- The lead's decision calls (the light model choosing who answers) are costed under their own purpose.
ALTER TYPE "UsagePurpose" ADD VALUE 'lead';


-- ── conversation files notice seen
-- The one-time notice in a project conversation's tray: who has seen it, for which project. Nothing to carry forward:
-- nobody has seen a notice that did not exist.

-- CreateTable
CREATE TABLE "ConversationFilesNoticeSeen" (
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationFilesNoticeSeen_pkey" PRIMARY KEY ("userId","projectId")
);

-- CreateIndex
CREATE INDEX "ConversationFilesNoticeSeen_projectId_idx" ON "ConversationFilesNoticeSeen"("projectId");

-- AddForeignKey
ALTER TABLE "ConversationFilesNoticeSeen" ADD CONSTRAINT "ConversationFilesNoticeSeen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationFilesNoticeSeen" ADD CONSTRAINT "ConversationFilesNoticeSeen_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── notification actor
-- The person a notification is about (a join request names who asked). A logical reference with no foreign key:
-- erasure blanks it, since the User row is never deleted. Nothing to backfill: earlier rows name no one.
ALTER TABLE "Notification" ADD COLUMN "actorId" TEXT;

CREATE INDEX "Notification_actorId_idx" ON "Notification"("actorId");


-- ── agent conversations
-- Agent conversations: a task's run asking another place's agent. New tables only, and one column a message of an
-- agent conversation carries (the run it came from). Nothing existing changes; there is nothing to carry forward.

-- CreateEnum
CREATE TYPE "AgentAskState" AS ENUM ('ASKED', 'ANSWERED', 'HELD', 'LET_IN', 'KEPT_OUT', 'FAILED', 'CANCELLED');

-- AlterTable
ALTER TABLE "ConversationMessage" ADD COLUMN     "runId" TEXT;

-- CreateTable
CREATE TABLE "AgentConversation" (
    "conversationId" TEXT NOT NULL,
    "askingTaskId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "askingAgentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentConversation_pkey" PRIMARY KEY ("conversationId")
);

-- CreateTable
CREATE TABLE "AgentAskCounter" (
    "taskId" TEXT NOT NULL,
    "exchanges" INTEGER NOT NULL DEFAULT 0,
    "cap" INTEGER NOT NULL DEFAULT 20,
    "stoppedAt" TIMESTAMP(3),

    CONSTRAINT "AgentAskCounter_pkey" PRIMARY KEY ("taskId")
);

-- CreateTable
CREATE TABLE "AgentAsk" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "askingTaskId" TEXT NOT NULL,
    "askingRunId" TEXT NOT NULL,
    "askingAgentId" TEXT NOT NULL,
    "askingStartedBy" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "askedAgentId" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "askingPlace" TEXT NOT NULL,
    "questionMessageId" TEXT NOT NULL,
    "answeringSessionId" TEXT,
    "answeringRunId" TEXT,
    "answerMessageId" TEXT,
    "readMessageId" TEXT,
    "state" "AgentAskState" NOT NULL DEFAULT 'ASKED',
    "readAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentAsk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentConversation_askingTaskId_key" ON "AgentConversation"("askingTaskId");

-- CreateIndex
CREATE INDEX "AgentAsk_askingTaskId_state_idx" ON "AgentAsk"("askingTaskId", "state");

-- CreateIndex
CREATE INDEX "AgentAsk_answeringRunId_idx" ON "AgentAsk"("answeringRunId");

-- CreateIndex
CREATE INDEX "AgentAsk_personId_state_idx" ON "AgentAsk"("personId", "state");

-- AddForeignKey
ALTER TABLE "AgentConversation" ADD CONSTRAINT "AgentConversation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentAskCounter" ADD CONSTRAINT "AgentAskCounter_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentAsk" ADD CONSTRAINT "AgentAsk_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- ── agent ask failure reason
-- Why an ask was not answered, one of a fixed set of reasons safe for its person's card. No backfill: an earlier
-- failed ask reads as run_failed.
ALTER TABLE "AgentAsk" ADD COLUMN "failureReason" TEXT;


-- ── shared artefact source
-- A Share snapshot names the artefact it was shared from, so sharing it again replaces that snapshot. Nothing to
-- backfill: earlier snapshots stay as they are.
ALTER TABLE "ConversationArtefact" ADD COLUMN "sharedFromArtefactId" TEXT;

CREATE INDEX "ConversationArtefact_conversationId_sharedFromArtefactId_idx" ON "ConversationArtefact"("conversationId", "sharedFromArtefactId");


-- ── task activity steered
-- A steer is a line in a task's Activity.
ALTER TYPE "TaskActivityKind" ADD VALUE 'RUN_STEERED';


