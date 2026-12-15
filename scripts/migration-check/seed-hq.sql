-- The rows the migration check puts in HQ's database at the schema it starts from, before the newer migrations run:
-- an organisation, a person, a project with a task, a conversation with a message, and a stored provider; and what the
-- planning migrations change: an archived epic with a task in it, milestones on one day and on two, types already
-- named Initiative, and each kind of comment. Every id
-- starts with migration-check-, which check.sql looks for afterwards. Written against the schema of the release the
-- check starts from; a column that release requires and this leaves out fails the seed, and is added here.
INSERT INTO "Org" ("id", "name", "updatedAt") VALUES ('migration-check-org', 'Migration check organisation', now());
INSERT INTO "User" ("id", "displayName") VALUES ('migration-check-person', 'Migration check person');
INSERT INTO "Project" ("id", "name", "key", "updatedAt") VALUES ('migration-check-project', 'Migration check project', 'MCHECK', now());
INSERT INTO "Task" ("id", "title", "projectId", "number", "onBehalfOfUserId", "updatedAt")
  VALUES ('migration-check-task', 'Migration check task', 'migration-check-project', 1, 'migration-check-person', now());
INSERT INTO "Conversation" ("id", "home", "projectId", "openedById", "updatedAt")
  VALUES ('migration-check-conversation', 'PROJECT', 'migration-check-project', 'migration-check-person', now());
INSERT INTO "ConversationMessage" ("id", "conversationId", "seq", "role", "kind", "body")
  VALUES ('migration-check-message', 'migration-check-conversation', 1, 'PERSON', 'TEXT', 'Migration check message');
INSERT INTO "AiProvider" ("id", "name", "vendor", "credentialKind", "baseUrl", "updatedAt")
  VALUES ('migration-check-provider', 'Migration check provider', 'openai_compatible', 'none', 'http://127.0.0.1:9/v1', now());
INSERT INTO "Project" ("id", "name", "key", "updatedAt") VALUES
  ('migration-check-project-own', 'Has its own type', 'MCOWN', now()),
  ('migration-check-project-two', 'Has two, one archived', 'MCTWO', now()),
  ('migration-check-project-epic', 'Calls its epics that', 'MCEPIC', now());
INSERT INTO "TaskType" ("id", "projectId", "name", "kind", "order", "archivedAt", "updatedAt") VALUES
  ('migration-check-type-task', 'migration-check-project', 'Task', 'TASK', 0, NULL, now()),
  ('migration-check-type-epic', 'migration-check-project', 'Epic', 'EPIC', 1, NULL, now()),
  ('migration-check-type-own', 'migration-check-project-own', 'initiative', 'CUSTOM', 2, NULL, now()),
  ('migration-check-type-two-a', 'migration-check-project-two', 'INITIATIVE', 'CUSTOM', 2, NULL, now()),
  ('migration-check-type-two-b', 'migration-check-project-two', 'Initiative', 'CUSTOM', 3, now(), now()),
  ('migration-check-type-renamed', 'migration-check-project-epic', 'Initiative', 'EPIC', 1, NULL, now());
INSERT INTO "TypeColumn" ("id", "typeId", "name", "order", "state", "defaultForState", "updatedAt") VALUES
  ('migration-check-column-own', 'migration-check-type-own', 'Proposed', 0, 'BACKLOG', true, now());
INSERT INTO "Milestone" ("id", "projectId", "name", "date", "createdAt", "updatedAt") VALUES
  ('migration-check-milestone-late', 'migration-check-project', 'Late', '2026-12-31', '2026-01-01', now()),
  ('migration-check-milestone-same-2', 'migration-check-project', 'Same day, made second', '2026-11-30', '2026-01-03', now()),
  ('migration-check-milestone-same-1', 'migration-check-project', 'Same day, made first', '2026-11-30', '2026-01-02', now()),
  ('migration-check-milestone-alone', 'migration-check-project-own', 'In a project with no tasks', '2026-11-30', '2026-01-02', now());
INSERT INTO "Task" ("id", "title", "projectId", "number", "typeId", "epicId", "milestoneId", "archived", "onBehalfOfUserId", "updatedAt") VALUES
  ('migration-check-epic', 'An archived epic', 'migration-check-project', 7, 'migration-check-type-epic', NULL, 'migration-check-milestone-late', true, 'migration-check-person', now()),
  ('migration-check-in-epic', 'A task in it', 'migration-check-project', 5, 'migration-check-type-task', 'migration-check-epic', NULL, false, 'migration-check-person', now());
INSERT INTO "TaskComment" ("id", "taskId", "authorType", "userId", "content", "savedFromConversation") VALUES
  ('migration-check-comment-person', 'migration-check-task', 'USER', 'migration-check-person', 'A person wrote this', false),
  ('migration-check-comment-saved', 'migration-check-task', 'USER', 'migration-check-person', 'Saved from a conversation', true),
  ('migration-check-comment-agent', 'migration-check-task', 'AGENT', NULL, 'An agent wrote this', false),
  ('migration-check-comment-clash', 'migration-check-task', 'USER', 'migration-check-person', E'I tried to merge the branch a into main, and nothing was merged: these files changed on main too.\nsecret.ts', false),
  ('migration-check-comment-merged', 'migration-check-task', 'USER', 'migration-check-person', 'The branch a was merged into main as v2 and closed.', false),
  ('migration-check-comment-behalf', 'migration-check-task', 'USER', 'migration-check-person', 'This task is now done on behalf of Avery Chen.', false);
