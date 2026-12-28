/**
 * The tools a person's connection keeps a project's own artefacts and the status updates with (toolOps.ts);
 * none deletes. An agent's run has five of them in its own words (runToolSchemas.ts); the upload is a connection's alone.
 */
import { z } from 'zod'
import { ARTEFACT_TITLE_MAX } from '@agenthix/core'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'

const PROJECT = z.string().min(1).max(100).describe("The project's id or key")
const STATUS_OF = z.string().min(1).max(100).optional()
  .describe("The project's id or key. Leave it out for the person's own status update, across their projects, which only they see")
const VERSION = z.string().min(1).max(100).optional()
const FILE = z.string().min(1).max(1024).optional().describe('One of its files, by path. Leave it out for the one it opens on')
const FROM = z.number().int().min(0).optional().describe('Where in the text to start: the `next` of the last answer, for a long file')
const FILES = z.array(z.object({
  path: z.string().min(1).max(1024).describe('Its path in the artefact, such as index.html or images/chart.svg'),
  text: z.string().describe('The whole file, as text'),
})).min(1).max(200).optional().describe('Files to add or replace, as text. The others stay as they are. For pictures, or more than about 80 kB in all, use an upload instead')
const REMOVE = z.array(z.string().min(1).max(1024)).min(1).max(200).optional().describe('Files to take away, by path. A file you leave out stays')
const REPLACE_ALL = z.boolean().optional().describe('What you send is all of it: every other file is taken away')
const UPLOAD = z.string().min(1).max(64).optional().describe('The uploadId of an upload whose files are all sent, instead of files (start_artefact_upload)')
const ENTRY = z.string().min(1).max(1024).optional().describe('The file it opens on: index.html, or its only file, unless you say')
const TITLE = z.string().min(1).max(ARTEFACT_TITLE_MAX).optional()

export const ARTEFACT_UPLOAD_TOOL = 'start_artefact_upload'

const PAGE_RULES =
  'A page is HTML that carries its own styles and scripts; it is shown in a frame that loads nothing from other sites. ' +
  'Send only the files that changed, such as a data.json the page reads: the others stay. Earlier versions are not kept. ' +
  'A page someone has open while only its data changes is sent the event artefactchange on its window, with detail.files, each ' +
  '{path, url, text}. If it draws them itself and calls preventDefault(), they keep their place; otherwise it loads again.'

export const PLACE_ARTEFACT_TOOLS: ControlPlaneTool[] = [
  {
    name: 'list_artefacts',
    area: 'knowledge',
    description:
      "A project's own artefacts, last updated first: pages, documents and files kept for everyone who works in it. Those " +
      "made in conversations are not here, and neither is the project's status update (read_status).",
    schema: { projectId: PROJECT },
  },
  {
    name: 'read_artefact',
    area: 'knowledge',
    description: "Read one of a project's artefacts: its files, its version, who updated it, and one file's text.",
    schema: { id: z.string().min(1).max(64).describe("The artefact's id (list_artefacts)"), file: FILE, from: FROM },
  },
  {
    name: 'publish_artefact',
    area: 'knowledge',
    description:
      `Publish an artefact to a project, or publish one again by its id. ${PAGE_RULES} To change one, read it first and ` +
      'pass its version: if it changed since, the call is refused and nothing is published.',
    schema: {
      projectId: PROJECT,
      id: z.string().min(1).max(64).optional().describe('The artefact to change. Leave it out to make a new one'),
      version: VERSION.describe('With id: the version you started from, as read_artefact gives it'),
      title: TITLE.describe('Its name. Needed for a new one; otherwise it keeps the one it has'),
      entry: ENTRY, files: FILES, remove: REMOVE, replaceAll: REPLACE_ALL, uploadId: UPLOAD,
    },
  },
  {
    name: 'read_status',
    area: 'knowledge',
    description:
      "Read a project's status update, or the person's own: the text of its page, its version, and who updated it when. " +
      'Says so when there is none yet.',
    schema: { projectId: STATUS_OF, file: FILE, from: FROM },
  },
  {
    name: 'write_status',
    area: 'knowledge',
    description:
      "Write a project's status update, or the person's own: one page, yours to design, that says where things are heading, " +
      'the risks, what was learned and why dates moved. Leave out what waits for someone: people see that live, and a copy ' +
      `goes out of date. ${PAGE_RULES} When there is one already, pass the version read_status gave.`,
    schema: {
      projectId: STATUS_OF, version: VERSION.describe('The version you started from, as read_status gives it. Leave it out only when there is none yet'),
      title: TITLE.describe('Leave it out to keep "Status update"'), entry: ENTRY, files: FILES, remove: REMOVE, replaceAll: REPLACE_ALL, uploadId: UPLOAD,
    },
  },
  {
    name: 'start_artefact_upload',
    area: 'knowledge',
    description:
      'Start an upload for an artefact or a status update too large for a call, or with pictures. Send each file as the ' +
      'body of a POST to the address with ?path=<its path>, with the token as a bearer, within the hour; then call ' +
      'publish_artefact or write_status with the uploadId. The answer has a command to copy.',
    schema: { projectId: STATUS_OF },
  },
]

export const ARTEFACT_UPLOAD_TOOLS = PLACE_ARTEFACT_TOOLS.filter(t => t.name === ARTEFACT_UPLOAD_TOOL)
