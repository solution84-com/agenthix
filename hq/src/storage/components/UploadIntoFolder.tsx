import { createContext, useCallback, useContext, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Upload } from 'lucide-react'
import { PLACE_UPLOAD_MAX_BYTES } from '@agenthix/core'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { useAttention } from '../../shared/components/AttentionDialog'
import { uploadIntoPlace, type PlaceFolder } from '../../shared/files/streamUpload'

type Row = { key: string; name: string; folder: string; state: 'uploading' | 'done' | 'failed'; progress: number; words?: string; file: File }

const TOO_LARGE = `is over ${PLACE_UPLOAD_MAX_BYTES / (1024 * 1024)} MB, the most one upload takes.`
/** A drop where the person may only read: said in the attention dialog, since they just did something (handler 1). */
export const DROP_REFUSED = "You can only read this folder, so nothing was uploaded. Ask one of the project's admins to make you a Member to add files."
let next = 0

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')

type FolderDrop = {
  /** Files dropped on a folder inside the one shown (a folder of the tree): written there; `onDone` after each one. */
  dropInto: (folder: string, files: File[], onDone?: () => void) => void
}
const DropContext = createContext<FolderDrop | null>(null)

/**
 * A folder row's drop target (a folder in the tree): files dropped on it are uploaded into that folder, not the one
 * shown, and the drop goes no further. Null outside Upload, so a tree drawn without it takes no drop.
 */
export function useFolderDrop(folder: string, onDone?: () => void): {
  over: boolean
  props: { onDragOver: (e: DragEvent) => void; onDragLeave: (e: DragEvent) => void; onDrop: (e: DragEvent) => void }
} | null {
  const drop = useContext(DropContext)
  const [over, setOver] = useState(false)
  if (!drop) return null
  return {
    over,
    props: {
      onDragOver: e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); setOver(true) },
      onDragLeave: () => setOver(false),
      onDrop: e => {
        if (!hasFiles(e)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(false)
        if (e.dataTransfer.files.length > 0) drop.dropInto(folder, [...e.dataTransfer.files], onDone)
      },
    },
  }
}

const inWords = (row: Row, shown: string) => (row.folder !== shown ? ` into ${row.folder || 'the top folder'}` : '')

/**
 * Upload in the file manager (adr-0204): Upload and dropping files on the folder shown, or on a folder of its tree
 * (`useFolderDrop`), for a folder the person may work in. Each file is checked and written on its own, and one failing
 * stops none of the others; a name already taken comes back numbered, and says so. Where the person may only read the
 * folder there is no Upload, and a drop says why nothing was uploaded rather than letting the browser open the file.
 */
export function UploadIntoFolder({ at, mayWork, offered = true, onUploaded, children, className = '', barClassName = 'mb-2' }: {
  at: PlaceFolder
  mayWork: boolean
  /** False where Upload is not offered for another reason than access (a file is open): nothing is taken then. */
  offered?: boolean
  /** The drop area's own layout, where it stands in for a flex child. */
  className?: string
  /** Where the Upload row and the uploads' list sit inside it. */
  barClassName?: string
  /** After each file is written into the folder shown, so the listing is read again. */
  onUploaded: () => void
  /** The folder's listing, which takes the drop. */
  children: ReactNode
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const attention = useAttention()
  const update = (key: string, patch: Partial<Row>) => setRows(now => now.map(r => (r.key === key ? { ...r, ...patch } : r)))
  const done = useRef(new Map<string, (() => void) | undefined>())

  const send = useCallback((file: File, key: string, folder: string) => {
    if (file.size > PLACE_UPLOAD_MAX_BYTES) return update(key, { state: 'failed', words: `${file.name} ${TOO_LARGE}` })
    update(key, { state: 'uploading', progress: 0, words: undefined })
    uploadIntoPlace({ ...at, folder }, file, progress => update(key, { progress }))
      .then(result => {
        update(key, { state: 'done', words: result.name !== file.name ? `Uploaded as ${result.name}: the name was taken.` : undefined })
        if (folder === at.folder) onUploaded()
        else done.current.get(key)?.()
      })
      .catch((err: Error) => update(key, { state: 'failed', words: err.message }))
  }, [at, onUploaded])

  const add = useCallback((files: File[], folder: string, onDone?: () => void) => {
    const added = files.map(file => ({ key: `upload-${next++}`, name: file.name, folder, state: 'uploading' as const, progress: 0, file }))
    for (const r of added) done.current.set(r.key, onDone)
    setRows(now => [...now.filter(r => r.state !== 'done'), ...added])
    for (const r of added) send(r.file, r.key, folder)
  }, [send])

  const refuse = useCallback(() => attention.show({ title: 'Nothing was uploaded', text: DROP_REFUSED }), [attention])
  const drop = useCallback<FolderDrop['dropInto']>((folder, files, onDone) => {
    if (mayWork) add(files, folder, onDone)
    else refuse()
  }, [mayWork, add, refuse])
  const context = useMemo<FolderDrop>(() => ({ dropInto: drop }), [drop])

  if (!offered) return <>{children}</>
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    setOver(false)
    if (e.dataTransfer.files.length > 0) drop(at.folder, [...e.dataTransfer.files])
  }
  const zone = {
    onDragOver: (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); if (mayWork) setOver(true) } },
    onDragLeave: () => setOver(false),
    onDrop,
  }
  if (!mayWork) {
    return (
      <div {...zone} data-testid="upload-drop" data-refused className={className}>
        <DropContext.Provider value={context}>{children}</DropContext.Provider>
        {attention.dialog}
      </div>
    )
  }
  return (
    <div
      {...zone}
      data-testid="upload-drop" data-over={over || undefined}
      className={`rounded-md ${className} ${over ? 'outline outline-2 outline-dashed outline-text-primary' : ''}`}
    >
      <div className={`flex justify-end ${barClassName}`}>
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}>
          <Upload size={13} aria-hidden /> Upload
        </Button>
        <input ref={input} type="file" multiple hidden aria-label="Files to upload"
          onChange={e => { add([...(e.target.files ?? [])], at.folder); e.target.value = '' }} />
      </div>
      {rows.length > 0 && (
        <ul aria-label="Uploads" className={`space-y-1 ${barClassName}`}>
          {rows.map(r => (
            <li key={r.key} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-small" data-state={r.state}>
              <span className="min-w-0 truncate text-text-primary">{r.name}</span>
              {r.state === 'uploading' && <span role="status" className="text-text-muted">Uploading{inWords(r, at.folder)} · {Math.round(r.progress * 100)}%</span>}
              {r.state === 'done' && <span className="text-text-muted">{r.words ?? `Uploaded${inWords(r, at.folder)}`}</span>}
              {r.state === 'failed' && (
                <>
                  <span role="status" className="min-w-0 text-text-secondary">Not uploaded: {r.words}</span>
                  <button type="button" className={`shrink-0 rounded text-link hover:underline ${FOCUS_RING}`} onClick={() => send(r.file, r.key, r.folder)}>Try again</button>
                  <button type="button" className={`shrink-0 rounded text-text-muted hover:underline ${FOCUS_RING}`} onClick={() => setRows(now => now.filter(x => x.key !== r.key))}>Remove</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <DropContext.Provider value={context}>{children}</DropContext.Provider>
    </div>
  )
}
