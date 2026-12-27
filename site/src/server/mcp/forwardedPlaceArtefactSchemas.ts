/**
 * An agent's tools for its own project's artefacts and status update, forwarded to hq with the calling run's id. Kept in
 * step with hq's `placeArtefacts/runToolSchemas.ts` by hand, fields and descriptions alike
 * (forwardedToolSchemas.drift.test.ts). A run that may change no files is not offered the two that write
 * (forwardedArtefactSchemas.ts, `WITHHELD_FROM_READ_ONLY_RUNS`).
 */
import { z } from 'zod'
import { ARTEFACT_TITLE_MAX } from '@agenthix/core'
import type { ForwardedTool } from './forwardedToolSchemas'
const FILE = z.string().min(1).max(1024).optional().describe('One of its files, by path. Leave it out for the one it opens on')
const FROM = z.number().int().min(0).optional().describe('Where in the text to start: the `next` of the last answer, for a long file')
const FILES = z.array(z.object({
  path: z.string().min(1).max(1024).describe('Its path in the artefact, such as index.html'),
  text: z.string().describe('The whole file, as text'),
})).min(1).max(200).optional().describe('Files to add or replace, as text. The others stay as they are')
const REMOVE = z.array(z.string().min(1).max(1024)).min(1).max(200).optional().describe('Files to take away, by path. A file you leave out stays')
const REPLACE_ALL = z.boolean().optional().describe('What you send is all of it: every other file is taken away')
const SHOWN = z.string().min(1).max(64).optional()
  .describe("Instead of files: an artefact of this conversation you have shown (artefact_show), whose files replace all of it. For pictures and larger pages")
const ENTRY = z.string().min(1).max(1024).optional().describe('The file it opens on: index.html, or its only file, unless you say')
const TITLE = z.string().min(1).max(ARTEFACT_TITLE_MAX).optional()
const RUN = z.string().optional().describe('Filled in by the site with the run this is called from; leave it out')

const PLACE_ARTEFACT_TOOLS: Array<Pick<ForwardedTool, 'name' | 'area' | 'description' | 'schema'>> = [
  {
    name: 'list_artefacts',
    area: 'knowledge',
    description:
      "The artefacts this project keeps as its own, last updated first, for everyone who works in it. This conversation's " +
      'are artefact_list, and the status update is read_status.',
    schema: { runId: RUN },
  },
  {
    name: 'read_artefact',
    area: 'knowledge',
    description: "Read one of the project's own artefacts: its files, its version, who updated it, and one file's text.",
    schema: { id: z.string().min(1).max(64).describe("The artefact's id (list_artefacts)"), file: FILE, from: FROM, runId: RUN },
  },
  {
    name: 'publish_artefact',
    area: 'knowledge',
    description:
      "Keep an artefact as the project's own, or publish one of those again by its id. Do it when you are asked to: what you " +
      'show in a conversation is artefact_new and artefact_show. A page is HTML that carries its own styles and scripts; it ' +
      'loads nothing from other sites. Send only the files that changed, such as a data.json the page reads: the others stay. ' +
      'Someone with the page open while only its data changes keeps their place if the page draws it itself: on the window event ' +
      'artefactchange it draws detail.files, each {path, url, text}, and calls preventDefault(). Otherwise it loads again. ' +
      'Earlier versions are not kept. To change one, ' +
      'read it first and pass its version: if it changed since, the call is refused.',
    schema: {
      id: z.string().min(1).max(64).optional().describe('The artefact to change. Leave it out to make a new one'),
      version: z.string().min(1).max(100).optional().describe('With id: the version you started from, as read_artefact gives it'),
      title: TITLE.describe('Its name. Needed for a new one; otherwise it keeps the one it has'),
      entry: ENTRY, files: FILES, remove: REMOVE, replaceAll: REPLACE_ALL, shownArtefactId: SHOWN, runId: RUN,
    },
  },
  {
    name: 'read_status',
    area: 'knowledge',
    description:
      "Read the project's status update, or, in a person's own space, theirs across their projects: the text of its page, " +
      'its version, and who updated it when. Says so when there is none yet.',
    schema: { file: FILE, from: FROM, runId: RUN },
  },
  {
    name: 'write_status',
    area: 'knowledge',
    description:
      "Write the project's status update, or, in a person's own space, theirs across their projects: one page, yours to " +
      'design, that says where things are heading, the risks, what was learned and why dates moved. Leave out what waits ' +
      'for someone: people see that live, and a copy goes out of date. A page is HTML that carries its own styles and ' +
      'scripts; it loads nothing from other sites. When there is one already, read it first and pass its version, and send ' +
      'only the files that changed: the others stay.',
    schema: {
      version: z.string().min(1).max(100).optional().describe('The version you started from, as read_status gives it. Leave it out only when there is none yet'),
      title: TITLE.describe('Leave it out to keep "Status update"'),
      entry: ENTRY, files: FILES, remove: REMOVE, replaceAll: REPLACE_ALL, shownArtefactId: SHOWN, runId: RUN,
    },
  },
]

export const PLACE_ARTEFACT_CHANGE_TOOLS = ['publish_artefact', 'write_status'] as const

export const FORWARDED_PLACE_ARTEFACT_TOOLS: ForwardedTool[] = PLACE_ARTEFACT_TOOLS.map(t => ({ ...t, runIdFromCaller: true as const }))
