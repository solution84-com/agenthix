import { ARTEFACT_TOOL_DECLARATIONS } from '../artefacts/artefactTools.js'
import { COMMENT_TOOL_DECLARATIONS } from '../comments/commentTools.js'
import { APP_TOOL_DECLARATIONS } from '../livePreview/appTools.js'
import { COMPUTER_TOOL_DECLARATIONS } from '../computers/agentTools.js'
import { WORKFLOW_TOOL_DECLARATIONS } from '../workflows/agentTools.js'
import { ATTACHMENT_COPY_DECLARATION } from '../files/attachments.js'
import { PROPOSE_SKILL_DECLARATION } from '../assets/skillTools.js'
import { COMMIT_TOOL_DECLARATION } from '../codeWork/commitTool.js'
import { MERGE_TOOL_DECLARATION } from '../codeWork/mergeTool.js'
import { UPDATE_TOOL_DECLARATION } from '../codeWork/updateTool.js'
import { CONVERSATION_ONLY_TASK_TOOLS, SERVED_TASK_TOOL_DECLARATIONS } from '../tasks/agentTools.js'

/**
 * Every tool a run's site forwards to hq that both apps build from a declaration in core. The site's tests check that
 * this is exactly the set it forwards from declarations, and hq's tests that each has a schema on its data path, so a
 * declaration one app uses and the other forgets fails a test instead of answering "Unknown operation" to a run.
 */
export const RUN_FORWARDED_DECLARED_TOOL_NAMES: readonly string[] = [
  ...WORKFLOW_TOOL_DECLARATIONS.map(d => d.name),
  ...COMPUTER_TOOL_DECLARATIONS.map(d => d.name),
  PROPOSE_SKILL_DECLARATION.name,
  ATTACHMENT_COPY_DECLARATION.name,
  COMMIT_TOOL_DECLARATION.name, MERGE_TOOL_DECLARATION.name, UPDATE_TOOL_DECLARATION.name,
  ...APP_TOOL_DECLARATIONS.map(d => d.name),
  ...ARTEFACT_TOOL_DECLARATIONS.map(d => d.name),
  ...COMMENT_TOOL_DECLARATIONS.map(d => d.name),
  ...SERVED_TASK_TOOL_DECLARATIONS.filter(d => !CONVERSATION_ONLY_TASK_TOOLS.has(d.name)).map(d => d.name),
]
