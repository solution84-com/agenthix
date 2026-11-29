import { filesNoticeSettingsLine } from '@agenthix/core'

/**
 * Who can see what, for a shared project (collaboration, section 2, *How a person is told*): the same as the one-time
 * notice in a project conversation's tray, said here for anyone who looks.
 */
export function FilesSharedLine({ projectName }: { projectName: string }) {
  return <p data-testid="files-shared-line" className="mt-3 text-small text-text-muted">{filesNoticeSettingsLine(projectName)}</p>
}
