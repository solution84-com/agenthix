import { useState } from 'react'
import { ChevronRight, Folder } from 'lucide-react'
import { visibleEntries } from '@agenthix/ui/projects'
import { Button, FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import { useFolder } from '../../storage/pages/filesToolData'
import { ReadNudge, useSiteRead } from '../../shared/siteRead'

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)

/** "Files › reports › q3": where a folder is, as the file manager names it. */
export function folderWords(folder: string): string {
  return ['Files', ...folder.split('/').filter(Boolean)].join(' › ')
}

/**
 * Picks a folder of a place's Files for Copy to… (attachments spec section 7): no folder is chosen until the person
 * picks one. It lists the folders under the one open, one level at a time; a folder's row opens it, and Use this
 * folder chooses the one open. A folder that could not be read says so in place, with Try again (the site's own words
 * when it did not answer).
 */
export function FolderChoice({ owner, onChoose }: { owner: { ownerType: 'project' | 'user'; ownerId: string }; onChoose: (folder: string) => void }) {
  const [dir, setDir] = useState('')
  const folder = useFolder(owner, dir)
  const read = useSiteRead(folder, { what: 'This folder' })
  const folders = folder.data ? visibleEntries(folder.data).filter(e => e.isDir).map(e => e.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })) : []
  const parts = dir.split('/').filter(Boolean)
  return (
    <div className="mt-1.5 rounded-lg border border-border bg-surface-1" data-testid="folder-choice">
      <nav aria-label="Folder" className="flex flex-wrap items-center gap-1 border-b border-border-subtle px-3 py-2 text-small">
        {['Files', ...parts].map((name, i) => {
          const at = parts.slice(0, i).join('/')
          const last = i === parts.length
          return (
            <span key={at || 'top'} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden className="text-text-muted">›</span>}
              {last ? <span className="font-medium text-text-primary">{name}</span>
                : <button type="button" onClick={() => setDir(at)} className={`rounded text-text-secondary hover:text-text-primary hover:underline ${FOCUS_RING_INSET}`}>{name}</button>}
            </span>
          )
        })}
      </nav>
      <div className="max-h-48 overflow-y-auto p-1">
        <ReadNudge read={read} className="px-2 py-1" />
        {read.failedWithoutData ? null : !folder.data ? (
          <p className="px-2 py-1.5 text-small text-text-muted">Loading…</p>
        ) : folders.length === 0 ? (
          <p className="px-2 py-1.5 text-small text-text-muted">No folders in here.</p>
        ) : (
          <ul aria-label="Folders">
            {folders.map(name => (
              <li key={name}>
                <button type="button" onClick={() => setDir(join(dir, name))}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-small max-sm:min-h-11 ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
                  <Folder size={14} aria-hidden className="shrink-0 text-text-muted" />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <ChevronRight size={14} aria-hidden className="shrink-0 text-text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border-subtle px-3 py-2">
        {dir ? <button type="button" onClick={() => setDir(parentOf(dir))} className={`rounded text-small text-text-secondary hover:text-text-primary hover:underline ${FOCUS_RING_INSET}`}>‹ Up</button> : <span />}
        <Button type="button" variant="secondary" size="sm" onClick={() => onChoose(dir)} disabled={read.failedWithoutData}>Use this folder</Button>
      </div>
    </div>
  )
}
