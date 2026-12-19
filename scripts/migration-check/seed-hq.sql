-- The rows the migration check puts in HQ's database at the schema it starts from, before the newer migrations run:
-- an organisation, a person, a project in a space with a task, a conversation with a message, and a stored provider; and
-- what the newer migrations touch: tasks with and without a milestone, under another and by themselves, archived and done.
-- Every id starts with migration-check-, which values-hq.sql looks for afterwards. Written against the schema of the
-- release the check starts from; a column that release requires and this leaves out fails the seed, and is added here.
INSERT INTO "Org" ("id", "name", "updatedAt") VALUES ('migration-check-org', 'Migration check organisation', now());
INSERT INTO "User" ("id", "displayName") VALUES ('migration-check-person', 'Migration check person');
INSERT INTO "Space" ("id", "name", "key", "kind", "updatedAt") VALUES ('migration-check-space', 'Migration check space', 'migration-check', 'TEAM', now());
INSERT INTO "Project" ("id", "name", "key", "spaceId", "updatedAt") VALUES ('migration-check-project', 'Migration check project', 'MCHECK', 'migration-check-space', now());
INSERT INTO "Task" ("id", "title", "projectId", "number", "onBehalfOfUserId", "updatedAt")
  VALUES ('migration-check-task', 'Migration check task', 'migration-check-project', 1, 'migration-check-person', now());
INSERT INTO "Conversation" ("id", "home", "projectId", "openedById", "updatedAt")
  VALUES ('migration-check-conversation', 'PROJECT', 'migration-check-project', 'migration-check-person', now());
INSERT INTO "ConversationMessage" ("id", "conversationId", "seq", "role", "kind", "body")
  VALUES ('migration-check-message', 'migration-check-conversation', 1, 'PERSON', 'TEXT', 'Migration check message');
INSERT INTO "AiProvider" ("id", "name", "vendor", "credentialKind", "baseUrl", "updatedAt")
  VALUES ('migration-check-provider', 'Migration check provider', 'openai_compatible', 'none', 'http://127.0.0.1:9/v1', now());
INSERT INTO "Milestone" ("id", "projectId", "number", "name", "date", "updatedAt") VALUES
  ('migration-check-milestone', 'migration-check-project', 2, 'Migration check milestone', '2026-12-31', now());
INSERT INTO "Task" ("id", "title", "projectId", "number", "parentId", "milestoneId", "labels", "state", "doneAt", "archived", "onBehalfOfUserId", "updatedAt") VALUES
  ('migration-check-due', 'Due for a milestone', 'migration-check-project', 3, NULL, 'migration-check-milestone', '[]', 'TODO', NULL, false, 'migration-check-person', now()),
  ('migration-check-under', 'Under it', 'migration-check-project', 4, 'migration-check-due', NULL, '[]', 'TODO', NULL, false, 'migration-check-person', now()),
  ('migration-check-labelled', 'Labelled operational', 'migration-check-project', 5, NULL, NULL, '["operational"]', 'TODO', NULL, false, 'migration-check-person', now()),
  ('migration-check-done', 'Done and archived', 'migration-check-project', 6, NULL, 'migration-check-milestone', '[]', 'DONE', '2026-12-01', true, 'migration-check-person', now());
