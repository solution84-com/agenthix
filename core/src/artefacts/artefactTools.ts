/**
 * The agent's artefact tools (artefacts spec section 4): served by the run's site's MCP server and forwarded to hq's
 * data API with the calling run's id, which the site fills in; hq checks the call's scope (the conversation the run
 * works for, its own channel, and of the main conversation only what has no source place or its own place's), asks
 * the site, and the site acts in the run's container. Declared once here so the two sides cannot drift.
 */
import type { ToolArea } from '../harness/toolAreas.js'
import type { ArtefactKind } from './artefactRecord.js'

export const ARTEFACT_TOOL_NAMES = {
  new: 'artefact_new',
  open: 'artefact_open',
  show: 'artefact_show',
  list: 'artefact_list',
  copy: 'artefact_copy',
  delete: 'artefact_delete',
} as const

export type ArtefactToolName = (typeof ARTEFACT_TOOL_NAMES)[keyof typeof ARTEFACT_TOOL_NAMES]

export type ArtefactToolArg = { type: 'string'; description: string; maxLength?: number }

export type ArtefactToolDeclaration = {
  name: ArtefactToolName
  area: ToolArea
  description: string
  args: Record<string, ArtefactToolArg>
  runIdFromCaller: true
}

const ID_ARG: ArtefactToolArg = { type: 'string', maxLength: 64, description: 'The artefact, by its id (from artefact_new or artefact_list)' }

export const ARTEFACT_TOOL_DECLARATIONS: readonly ArtefactToolDeclaration[] = [
  {
    name: ARTEFACT_TOOL_NAMES.new,
    area: 'conversation',
    description:
      'Make an artefact: something substantial to show the people in this conversation and improve with them, such ' +
      'as a page, a diagram or a document. Answers its id and an empty working folder: write its files there with ' +
      'your file tools, then call artefact_show. Use the simplest kind that does the job: Markdown for writing, ' +
      'Mermaid (.mmd) for diagrams, CSV for data, HTML only when it must look or behave a certain way. Short tables ' +
      'and diagrams stay in your reply.',
    args: {
      title: { type: 'string', maxLength: 200, description: 'What the card says, e.g. "Checkout layouts"' },
      entry: { type: 'string', maxLength: 255, description: 'The file it opens on, e.g. index.html, plan.md or flow.mmd' },
    },
    runIdFromCaller: true,
  },
  {
    name: ARTEFACT_TOOL_NAMES.open,
    area: 'conversation',
    description:
      "Fetch an artefact's published files into a working folder, to carry on from them. Answers the folder; a " +
      'working folder already there is replaced. Working folders last only as long as this run.',
    args: { id: ID_ARG },
    runIdFromCaller: true,
  },
  {
    name: ARTEFACT_TOOL_NAMES.show,
    area: 'conversation',
    description:
      'Publish an artefact from its working folder: the people in the conversation see exactly what the folder holds ' +
      'now. The first time, its card appears in the conversation; after that everyone viewing it sees it refresh. ' +
      'Links, files with a second hard link and files over the size cap make it fail, publishing nothing.',
    args: { id: ID_ARG },
    runIdFromCaller: true,
  },
  {
    name: ARTEFACT_TOOL_NAMES.list,
    area: 'conversation',
    description: "This conversation's artefacts you can reach: id, title, kind and when each was last updated.",
    args: {},
    runIdFromCaller: true,
  },
  {
    name: ARTEFACT_TOOL_NAMES.copy,
    area: 'conversation',
    description:
      "Copy an artefact's published files into a new folder of this place, named after the artefact's title, as " +
      'ordinary files that last, keeping their names and subfolders. A folder name already taken gets a number ' +
      '(Title (2)); nothing is merged or overwritten. Answers the folder it made. Only into the place it came from.',
    args: {
      id: ID_ARG,
      to: { type: 'string', maxLength: 1024, description: 'The folder to make the artefact\'s folder in, inside this place, e.g. files/designs' },
    },
    runIdFromCaller: true,
  },
  {
    name: ARTEFACT_TOOL_NAMES.delete,
    area: 'conversation',
    description: 'Delete an artefact: it goes to Recently deleted for 30 days, where a person can restore it.',
    args: { id: ID_ARG },
    runIdFromCaller: true,
  },
]

export const ARTEFACT_TOOL_NAME_SET: ReadonlySet<string> = new Set(ARTEFACT_TOOL_DECLARATIONS.map(d => d.name))

export type ArtefactToolArgs = {
  artefact_new: { title: string; entry: string }
  artefact_open: { id: string }
  artefact_show: { id: string }
  artefact_list: Record<string, never>
  artefact_copy: { id: string; to: string }
  artefact_delete: { id: string }
}

export type ArtefactListEntry = { id: string; title: string; kind: ArtefactKind; entry: string; updatedAt: string | null }

export type ArtefactToolResult = {
  artefact_new: { id: string; kind: ArtefactKind; entry: string; folder: string }
  artefact_open: { id: string; folder: string; files: number }
  /** `first`: its card was put in the conversation by this call. `changed`: how many files differed from before. */
  artefact_show: { id: string; files: number; changed: number; removed: number; first: boolean }
  artefact_list: { artefacts: ArtefactListEntry[] }
  /** `folder`: the folder made under `to`, named after the title (numbered when taken); `files` are inside it. */
  artefact_copy: { id: string; to: string; folder: string; files: { path: string; as: string }[] }
  artefact_delete: { id: string; deleted: true }
}

/** What a run's prompt says about artefacts, in place of the `artefacts/` folder it no longer has (section 4). */
export const ARTEFACT_PROMPT_LINES =
  'To show the people in this conversation something substantial you mean to improve with them (a page, a diagram, a ' +
  'document, a table of options), make it an artefact: artefact_new gives you a working folder, you write its files ' +
  'there with your file tools, and artefact_show publishes it to the conversation. Publish again after each change. ' +
  'Keep short tables and diagrams inline in your reply.'
