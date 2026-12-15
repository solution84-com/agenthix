/**
 * AS2: whether someone does a project's work is asked of `projects/membership.ts`, never worked out from the member table.
 * A row there says a person has a role, and a Viewer and a Planner have one; code that looked for a row alone would let
 * them in. This lists the files that read the table, each for a reason that isn't that question.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const SRC = path.resolve(__dirname, '../../..')

const MAY_READ: Record<string, string> = {
  'projects/membership.ts': 'the checks themselves',
  'projects/taskAccess.ts': 'the checks on tasks',
  'projects/openTo.ts': "a space's members, not a project's",
  // Changing who is in a project, and what follows from it.
  'projects/memberActions.ts': 'adding, removing and the roles',
  'projects/ownRole.ts': 'whether someone would raise their own role',
  'projects/takeOver.ts': 'an organisation admin taking a project over',
  'projects/moveProject.ts': "telling a moved project's admins",
  'projects/moveProjectPreview.ts': "a space's members who aren't the project's",
  'projects/accessPreview.ts': "how many people who aren't in it start or stop seeing its tasks",
  'projects/closeProject.ts': "its teams' people, when it reopens",
  'projects/projectService.ts': 'everyone who loses a deleted project',
  'org/teams/membershipChange.ts': "a team's change to its projects",
  'org/teams/writeThrough.ts': "a team's change to its projects",
  'settings/leaving.ts': 'someone leaving the organisation',
  'settings/removalHandover.ts': 'someone leaving the organisation',
  'sites/membershipEnding.ts': 'whose containers end with their membership',
  // Showing who the people are, and each person's role.
  'projects/queries.ts': "the reader's own role, in the list of projects",
  'projects/projectCardQueries.ts': "the reader's own role, in the list of projects",
  'projects/memberQueries.ts': "a project's people",
  'projects/memberListQuery.ts': "a project's people",
  'projects/projectPeopleQueries.ts': "a project's people",
  'projects/projectPreview.ts': "a project's people",
  'projects/taskMentions.ts': 'whom a comment may name',
  'projects/onBehalfOfOperations.ts': 'who a task may be for: its Members and Admins, by role',
  'projects/orgAdminFacts.ts': 'how many people a project an organisation admin is not in has',
  'org/teams/teamQueries.ts': "a project's people",
  'settings/orgPeopleQueries.ts': 'the projects a person is in, to an organisation admin',
  'settings/personCard.ts': 'the projects two people share',
  'auth/actions.ts': 'the projects an invitation may name',
  'auth/invitationViews.ts': 'the projects an invitation may name',
  'spaces/spaceView.ts': "the reader's own role, in a space's projects",
  'sites/scheduled/scheduledChanges.ts': 'whose work a pause stops, by role',
}

/** The table by name, or through a project's `members` or a person's `projectMemberships`. */
const READS = /\bprojectMember\.(find|count|group|aggregate)|\bprojectMemberships\b|\bmembers: \{ (some|none|every|where): \{ userId|\bmembers: \{ (where|select): \{ userId/

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' || full === path.join(SRC, 'test') ? [] : sources(full)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}

it('only these files read who is in a project, and none to decide what they may do @AS2 @SC-2386', () => {
  const found = sources(SRC).filter(f => READS.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(SRC, f).split(path.sep).join('/'))
  expect(found.filter(f => !(f in MAY_READ)), 'ask projects/membership.ts or projects/taskAccess.ts instead').toEqual([])
  expect(Object.keys(MAY_READ).filter(f => !found.includes(f)), 'no longer reads the table: take it off the list').toEqual([])
})
