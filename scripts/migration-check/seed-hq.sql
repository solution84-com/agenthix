-- The rows the migration check puts in HQ's database at the schema it starts from, before the newer migrations run:
-- an organisation, a person, a project with a task, a conversation with a message, and a stored provider; and what the
-- planning migrations change: an archived epic with a task in it, milestones on one day and on two, types already
-- named Initiative, each kind of comment, a board filtered by an epic, and an edit that set one, an epic with a start time or a run in line, and a project filed under a product. Every id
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
INSERT INTO "Task" ("id", "title", "projectId", "number", "typeId", "runState", "executionState", "runStartedBy", "scheduleAt", "scheduleNextDueAt", "onBehalfOfUserId", "updatedAt") VALUES
  ('migration-check-epic-due', 'An epic with a start time', 'migration-check-project', 8, 'migration-check-type-epic', 'RUN_NONE', 'NOT_STARTED', NULL, '2030-01-01 09:00', '2030-01-01 09:00', 'migration-check-person', now()),
  ('migration-check-epic-line', 'An epic left in line', 'migration-check-project', 9, 'migration-check-type-epic', 'RUN_QUEUED', 'WAITING', 'person', NULL, NULL, 'migration-check-person', now()),
  ('migration-check-task-due', 'A task with a start time', 'migration-check-project', 10, 'migration-check-type-task', 'RUN_QUEUED', 'WAITING', 'person', '2030-01-01 09:00', '2030-01-01 09:00', 'migration-check-person', now());
INSERT INTO "Board" ("id", "name", "projectId", "view", "filter", "updatedAt") VALUES
  ('migration-check-board-epic', 'Filtered by an epic', 'migration-check-project', 'STATE', '{"sprint": {"current": true}, "epicId": "migration-check-epic"}', now()),
  ('migration-check-board-none', 'Filtered by nothing', 'migration-check-project', 'STATE', '{}', now());
INSERT INTO "TaskActivity" ("id", "taskId", "kind", "userId", "detail") VALUES
  ('migration-check-activity-epic', 'migration-check-in-epic', 'EDITED', 'migration-check-person', '{"fields": ["planStart", "epicId", "milestoneId"]}'),
  ('migration-check-activity-other', 'migration-check-in-epic', 'EDITED', 'migration-check-person', '{"fields": ["title"]}');
-- A project filed under a product, which the product tree's migration makes the first product it works on.
INSERT INTO "Product" ("id", "name", "slug", "updatedAt") VALUES ('migration-check-product', 'Migration check product', 'migration-check-product', now());
INSERT INTO "Project" ("id", "name", "key", "productId", "updatedAt")
  VALUES ('migration-check-project-product', 'Filed under a product', 'MCPROD', 'migration-check-product', now());
