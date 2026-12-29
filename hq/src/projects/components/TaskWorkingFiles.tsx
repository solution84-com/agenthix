import { useContext, useState } from 'react'
import { FileText, Folder } from 'lucide-react'
import type { LocationRef } from '@agenthix/core'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM, FOCUS_RING } from '@agenthix/ui/primitives'
import { isSiteUnreachable } from '../../shared/siteSilence'
import { PlaceWaits } from '../../places/placeWaits'
import { useTaskFolder } from '../hooks/useTaskFiles'
import { Nudge, useBackgroundRead } from '@agenthix/ui/attention'
import type { ListedEntry } from '@agenthix/ui/projects'
import { UploadIntoFolder } from '../../storage/components/UploadIntoFolder'

const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')

/** The task's files: its own folder, the one open in the file viewer, and how to open one. */
export interface TaskFilesFacts {
  loc: LocationRef | null
  selected?: string
  onOpen: (path: string) => void
}

const shownEntries = (entries: ListedEntry[] | undefined) => (entries ?? []).filter(e => !e.name.startsWith('.'))

/** How many files and folders the top of the task's folder holds: the Files tab's count. */
export function useWorkingFileCount(loc: LocationRef | null): number | undefined {
  const folder = useTaskFolder(loc, '')
  return folder.entries ? shownEntries(folder.entries).length : undefined
}

/**
 * A task's files (spec part 3, *A task's files*), the task page's Files tab: its own folder on the site,
 * where its runs work, listed folder by folder. A file opens beside the task. Upload and drop write into the folder
 * shown, for someone who may work there.
 */
export function TaskWorkingFiles({ loc, selected, onOpen, mayWork = false }: {
  loc: LocationRef
  /** Whether the person may work in the task's folder: Upload and dropping files are offered then (adr-0204). */
  mayWork?: boolean
  /** The path of the file open beside the task. */
  selected?: string
  onOpen: (path: string) => void
}) {
  const waits = useContext(PlaceWaits)
  const [dir, setDir] = useState(() => (selected ? parentOf(selected) : ''))
  const folder = useTaskFolder(loc, dir)
  const entries = shownEntries(folder.entries)
  const read = useBackgroundRead({ data: folder.entries, error: folder.error, dataUpdatedAt: folder.dataUpdatedAt, refetch: folder.refetch }, { what: 'The files' })

  // The way back up stays whether the folder is loading, could not be listed, or is shown.
  const up = dir ? (
    <button type="button" onClick={() => setDir(parentOf(dir))} className={`rounded block truncate text-small text-link hover:underline ${FOCUS_RING}`}>
      ‹ {dir}
    </button>
  ) : null
  if (read.failedWithoutData) {
    return (
      <>
        {up}
        {!isSiteUnreachable(folder.error) ? read.nudge : (
          <Nudge place="meta" action={{ label: 'Try again', onClick: () => void folder.refetch() }}>
            {waits ? waits(new Date()) : "The site holding this task's files isn't answering."}
          </Nudge>
        )}
      </>
    )
  }
  // Loading, the quiet retries included: an empty panel would read as no files.
  if (!folder.entries) return <>{up}<p className="text-small text-text-muted">Loading…</p></>
  const at = { ownerType: loc.ownerType, ownerId: loc.ownerId, taskId: loc.taskId, folder: dir }
  const refetch = () => void folder.refetch()
  if (!dir && entries.length === 0) {
    return (
      <UploadIntoFolder at={at} mayWork={mayWork} onUploaded={refetch}>
        <p className="text-small text-text-muted">The files this task's runs write in its own folder show here.</p>
      </UploadIntoFolder>
    )
  }

  return (
    <UploadIntoFolder at={at} mayWork={mayWork} onUploaded={refetch}>
    <div>
      {read.nudge}
      <div className="space-y-0.5">
        {up}
        <ul className="space-y-0.5">
          {entries.map(entry => {
            const path = joinPath(dir, entry.name)
            const Icon = entry.isDir ? Folder : FileText
            return (
              <li key={entry.name}>
                <button
                  type="button"
                  onClick={() => (entry.isDir ? setDir(path) : onOpen(path))}
                  aria-current={path === selected ? 'true' : undefined}
                  className={`flex w-full items-center gap-1.5 rounded-lg px-1 text-left text-small ${FOCUS_RING_INSET} ${path === selected ? ROW_CHOSEN : ROW_ITEM}`}
                >
                  <Icon size={11} className="shrink-0 text-text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
    </UploadIntoFolder>
  )
}
