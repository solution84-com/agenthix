/**
 * The one-time notice in a project conversation's message box (since 1.9; the unit's collaboration spec, section 2):
 * the first time someone adds a file there, the tray says what stays in the conversation and what a copy into the
 * project shares, with *Got it*. Once per person per project, kept by hq; the project's settings page says the same
 * under who can see what (`filesNoticeSettingsLine`).
 */

export type GetFilesNoticeArgs = { conversationId: string }

/** `show`: whether the tray says it to this person now; `text` is what it says. */
export type FilesNotice = { show: boolean; text: string | null }

export type DismissFilesNoticeArgs = { conversationId: string }

/** What a project conversation's tray says once, naming the conversation's agent and its project. */
export function filesNoticeText(agentName: string, projectName: string): string {
  return `Your messages and files stay in this conversation. If ${agentName} copies a file into ${projectName} to work on it, ` +
    `${projectName}'s agents can read that copy. For something only for you, use your own space.`
}

/** The same, on the project's settings page under who can see what. */
export function filesNoticeSettingsLine(projectName: string): string {
  return `Messages and files in a conversation stay in that conversation. A copy an agent makes into ${projectName} to work on ` +
    `can be read by ${projectName}'s agents. For something only for you, use your own space.`
}
