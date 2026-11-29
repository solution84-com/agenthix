import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dataLosses, droppedAsBreaking, unmarkedLosses } from '../migration-check/narrowing.mjs'
import { lostRows } from '../migration-check/compare.mjs'

const whats = (sql) => dataLosses(sql).map((l) => `${l.what} ${l.table}${l.column ? `.${l.column}` : ''}`)

test('a migration that only adds loses nothing @SC-2192', () => {
  assert.deepEqual(whats(`
    -- AlterTable
    ALTER TABLE "Run" ADD COLUMN "note" TEXT;
    CREATE TABLE "Board" ("id" TEXT NOT NULL, CONSTRAINT "Board_pkey" PRIMARY KEY ("id"));
    CREATE INDEX "Run_note_idx" ON "Run"("note");
    DROP INDEX "Run_old_idx";`), [])
})

test('a dropped table and a dropped column are found @SC-2192', () => {
  assert.deepEqual(whats(`
    DROP TABLE "Old";
    ALTER TABLE "Run" DROP COLUMN "legacy",
    ADD COLUMN "fresh" TEXT,
    DROP COLUMN "other";`), ['drops the table Old', 'drops the column Run.legacy', 'drops the column Run.other'])
})

test("a column's type changed is found, however it is written @SC-2192", () => {
  assert.deepEqual(whats(`
    ALTER TABLE "Run" ALTER COLUMN "size" SET DATA TYPE INTEGER;
    ALTER TABLE public."Run" ALTER COLUMN "kind" TYPE "RunKind" USING ("kind"::text::"RunKind");`),
  ["changes the column's type Run.size", "changes the column's type Run.kind"])
})

test('dropping a constraint, a default or NOT NULL loses no data @SC-2192', () => {
  assert.deepEqual(whats(`
    ALTER TABLE "Run" DROP CONSTRAINT "Run_fkey";
    ALTER TABLE "Run" ALTER COLUMN "note" DROP DEFAULT, ALTER COLUMN "note" DROP NOT NULL;`), [])
})

test('a column made required needs a default or a backfill @SC-2192', () => {
  assert.deepEqual(whats('ALTER TABLE "Run" ALTER COLUMN "note" SET NOT NULL;'), ['makes the column required with no default or backfill Run.note'])
  assert.deepEqual(whats(`ALTER TABLE "Run" ALTER COLUMN "note" SET DEFAULT '', ALTER COLUMN "note" SET NOT NULL;`), [])
  assert.deepEqual(whats(`UPDATE "Run" SET "note" = '' WHERE "note" IS NULL; ALTER TABLE "Run" ALTER COLUMN "note" SET NOT NULL;`), [])
})

test('comments and quoted text are not read as statements @SC-2192', () => {
  assert.deepEqual(whats(`/* DROP TABLE "A"; */ -- DROP TABLE "B";
    INSERT INTO "Note" ("text") VALUES ('DROP TABLE "C"; and, more');`), [])
})

test('the check refuses a loss only when no commit that made the migration is marked breaking @SC-2192', () => {
  const sql = { 'hq/migrations/2_drop/migration.sql': 'ALTER TABLE "Run" DROP COLUMN "legacy";' }
  const read = (file) => sql[file]
  const file = 'hq/migrations/2_drop/migration.sql'
  assert.deepEqual(unmarkedLosses([{ file, messages: ['feat(hq): runs lose their legacy field'] }], read),
    ['hq/migrations/2_drop/migration.sql drops the column "Run"."legacy"'])
  assert.deepEqual(unmarkedLosses([{ file, messages: [] }], read).length, 1)
  assert.deepEqual(unmarkedLosses([{ file, messages: ['feat(hq)!: runs lose their legacy field\n\nBREAKING CHANGE: export it first.'] }], read), [])
})

const MARKED = 'feat(hq)!: task attachments go\n\nBREAKING CHANGE: install 0.1 again.'
const sqlOf = {
  'hq/migrations/3_drop/migration.sql': 'DROP TABLE "TaskAttachment"; ALTER TABLE "Task" DROP COLUMN "label";',
  'site/migrations/3_drop/migration.sql': 'DROP TABLE "Lease";',
}
const readSql = (file) => sqlOf[file]

test('a table is accepted as dropped only from its own app\'s migration, made in a commit marked breaking @SC-2192', () => {
  const hq = { file: 'hq/migrations/3_drop/migration.sql', messages: [MARKED] }
  const site = { file: 'site/migrations/3_drop/migration.sql', messages: [MARKED] }
  assert.deepEqual(droppedAsBreaking([hq, site], readSql, 'hq'), [{ table: 'TaskAttachment', file: hq.file }])
  assert.deepEqual(droppedAsBreaking([hq, site], readSql, 'site'), [{ table: 'Lease', file: site.file }])
  assert.deepEqual(droppedAsBreaking([{ ...hq, messages: ['feat(hq): task attachments go'] }], readSql, 'hq'), [])
  assert.deepEqual(droppedAsBreaking([{ ...hq, messages: [] }], readSql, 'hq'), [])
})

const before = 'Task|1\nTaskAttachment|2\nTask|seeded|1\nTaskAttachment|seeded|0\n'

test('a table dropped by a migration marked breaking may be gone after, both its counts with it @SC-2192', () => {
  assert.deepEqual(lostRows(before, 'Task|1\nTask|seeded|1\n', ['TaskAttachment']), [])
})

test('a table gone without that mark still fails, and so do rows lost from a table still there @SC-2192', () => {
  assert.deepEqual(lostRows(before, 'Task|1\nTask|seeded|1\n', []),
    ['TaskAttachment: 2 before, no table after', 'TaskAttachment|seeded: 0 before, no table after'])
  assert.deepEqual(lostRows(before, 'Task|0\nTask|seeded|0\n', ['TaskAttachment']),
    ['Task: 1 before, 0 after', 'Task|seeded: 1 before, 0 after'])
  assert.deepEqual(lostRows(before, 'Task|1\nTaskAttachment|1\nTask|seeded|1\nTaskAttachment|seeded|0\n', ['TaskAttachment']),
    ['TaskAttachment: 2 before, 1 after'])
  assert.deepEqual(lostRows(before, 'TaskAttachment|2\nTaskAttachment|seeded|0\n', ['TaskAttachment']),
    ['Task: 1 before, no table after', 'Task|seeded: 1 before, no table after'])
})
