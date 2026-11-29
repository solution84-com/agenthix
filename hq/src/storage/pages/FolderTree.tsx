import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { EntryIcon, joinPath, visibleEntries, type ListedEntry } from '@agenthix/ui/projects'
import { useFolder, type Target } from './filesToolData'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM, Tooltip } from '@agenthix/ui/primitives'
import { ReadNudge, useSiteRead } from '../../shared/siteRead'
import { useFolderDrop } from '../components/UploadIntoFolder'

/** The folders on the way to a file: `a/b/c.md` is in `a` and `a/b`. */
export function foldersTo(path: string | null): string[] {
  const parts = (path ?? '').split('/').filter(Boolean).slice(0, -1)
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** A tree's order (M3): folders first, then files, each by name as a person reads it. */
export function treeOrder(entries: readonly ListedEntry[]): ListedEntry[] {
  return [...entries].sort((a, b) => Number(!!b.isDir) - Number(!!a.isDir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
}

interface Shared {
  target: Target
  selected: string | null
  open: ReadonlySet<string>
  toggle: (path: string) => void
  onOpenFile: (path: string) => void
  /** Files uploaded into each folder by a drop on its row: its listing is read again. */
  uploaded: ReadonlyMap<string, number>
  onUploadedInto: (path: string) => void
}

/**
 * A location's folders as a tree (wide Files, a workspace's files): each folder opening in place beneath itself,
 * folders first and then files by name, each with its icon. The open file is marked with the selected fill, the folders
 * on its way start open, and it is scrolled into view (S4). Inside Upload, files dropped on a folder's row are uploaded
 * into that folder, which opens to show them.
 */
export function FolderTree({ target, selected, onOpenFile }: {
  target: Target
  selected: string | null
  onOpenFile: (path: string) => void
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(foldersTo(selected)))
  // A file opened from elsewhere (a link, the viewer) opens its folders too; folders the person closed stay closed.
  useEffect(() => {
    const wanted = foldersTo(selected)
    setOpen(prev => (wanted.every(f => prev.has(f)) ? prev : new Set([...prev, ...wanted])))
  }, [selected])
  const toggle = (path: string) => setOpen(prev => {
    const next = new Set(prev)
    if (!next.delete(path)) next.add(path)
    return next
  })
  const [uploaded, setUploaded] = useState<ReadonlyMap<string, number>>(new Map())
  const onUploadedInto = (path: string) => {
    setUploaded(prev => new Map(prev).set(path, (prev.get(path) ?? 0) + 1))
    setOpen(prev => (prev.has(path) ? prev : new Set([...prev, path])))
  }
  return <Level s={{ target, selected, open, toggle, onOpenFile, uploaded, onUploadedInto }} path="" depth={0} />
}

function Level({ s, path, depth }: { s: Shared; path: string; depth: number }) {
  const folder = useFolder(s.target, path)
  const read = useSiteRead(folder, { what: 'This folder' })
  const { data, refetch } = folder
  const uploads = s.uploaded.get(path) ?? 0
  useEffect(() => { if (uploads > 0) void refetch() }, [uploads, refetch])
  // Only the top level speaks: a deeper folder that could not be read stays closed, as one still loading does.
  if (read.failedWithoutData) return depth === 0 ? <ReadNudge read={read} /> : null
  if (!data) return depth === 0 ? <p className="px-4 py-3 text-small text-text-muted">Loading…</p> : null
  const rows = treeOrder(visibleEntries(data))
  if (rows.length === 0 && depth === 0) {
    return <p className="px-4 py-3 text-small text-text-muted">No files yet. Ask an agent to write one, for example “put this in specs”.</p>
  }
  return (
    <>
      {depth === 0 && <ReadNudge read={read} />}
      <ul className={depth === 0 ? 'px-2' : undefined}>
        {rows.map(e => {
          const full = joinPath(path, e.name)
          return (
            <li key={e.name}>
              <TreeRow s={s} entry={e} full={full} depth={depth} />
              {e.isDir && s.open.has(full) && <Level s={s} path={full} depth={depth + 1} />}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function TreeRow({ s, entry, full, depth }: { s: Shared; entry: ListedEntry; full: string; depth: number }) {
  const row = useRef<HTMLButtonElement>(null)
  const name = useRef<HTMLSpanElement>(null)
  const [cut, setCut] = useState(false)
  const chosen = s.selected === full
  useEffect(() => {
    if (chosen) row.current?.scrollIntoView?.({ block: 'nearest' })
  }, [chosen])
  const isOpen = s.open.has(full)
  const drop = useFolderDrop(full, () => s.onUploadedInto(full))
  const dropping = entry.isDir && drop
  // The tooltip is for a name cut with …; measured as the pointer or focus arrives, so a resize is covered.
  const measure = () => setCut(!!name.current && name.current.scrollWidth > name.current.clientWidth)
  return (
    <Tooltip label={entry.name} side="bottom" disabled={!cut}>
    <button
      ref={row}
      onMouseEnter={measure}
      onFocus={measure}
      {...(dropping ? drop.props : {})}
      data-drop-over={dropping && drop.over ? 'true' : undefined}
      type="button"
      onClick={() => (entry.isDir ? s.toggle(full) : s.onOpenFile(full))}
      aria-current={chosen ? 'true' : undefined}
      aria-expanded={entry.isDir ? isOpen : undefined}
      // A long name is cut with … at the row's end (DESIGN-SYSTEM.md, Long text in a row): the whole name shows at once.
      style={{ paddingLeft: 12 + depth * 14 }}
      className={`flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-3 text-left text-small ${FOCUS_RING_INSET} ${chosen ? ROW_CHOSEN : ROW_ITEM} ${dropping && drop.over ? 'outline outline-2 outline-dashed -outline-offset-2 outline-text-primary' : ''}`}
    >
      {entry.isDir
        ? (isOpen ? <ChevronDown size={13} aria-hidden className="shrink-0" /> : <ChevronRight size={13} aria-hidden className="shrink-0" />)
        : <span className="w-[13px] shrink-0" aria-hidden />}
      <EntryIcon name={entry.name} isDir={entry.isDir} />
      <span ref={name} className="truncate">{entry.name}</span>
    </button>
    </Tooltip>
  )
}
