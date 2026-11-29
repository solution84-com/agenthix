import { useState } from 'react'
import { ChevronDown, Folder } from 'lucide-react'
import { copyAttachmentTo, getProjects, useQuery } from 'wasp/client/operations'
import { AttentionDialog, Button, FIELD, FOCUS_RING, Modal, NativeSelect } from '@agenthix/ui/primitives'
import { actionErrorText } from '../hooks/threadState'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import type { CopyPlace, ShownAttachment } from './attachmentToolsContext'
import { FolderChoice, folderWords } from './FolderChoice'

type Phase =
  | { at: 'choosing' }
  | { at: 'copying' }
  | { at: 'failed'; why: string }
  | { at: 'done'; name: string; path: string }

/** What Copy to… says once it is done: where the copy is, and its new name when the one it had was taken. */
export function copiedWords(attachment: string, place: string, folder: string, copiedAs: string): string {
  const where = `${place} › ${folderWords(folder)}`
  return copiedAs === attachment ? `Copied to ${where}.` : `Copied to ${where} as ${copiedAs}: the name was taken.`
}

/**
 * Copy to… (attachments spec section 7; security rule 11): a person's act, under their name, putting a lasting copy of a
 * photo or file in a place's Files. The dialog names the file and, once picked, the destination; no folder is chosen
 * until the person picks one, so Copy waits. A copy that did not work is the attention dialog, with Try again (the
 * server's words, which name R3's refusal: "This came from Payments; copy it there, or share it first"); closing it goes
 * back to the choice. Done, it says where the copy is and opens it in the place.
 */
export function CopyAttachmentDialog({ conversationId, attachment, places, onClose }: {
  conversationId: string
  attachment: ShownAttachment
  /** At least one: the item is absent without a place the person may work in. */
  places: CopyPlace[]
  onClose: () => void
}) {
  const [placeAt, setPlaceAt] = useState(0)
  const place = places[placeAt] ?? places[0]!
  const [folder, setFolder] = useState<string | null>(null)
  const [browsing, setBrowsing] = useState(false)
  const [phase, setPhase] = useState<Phase>({ at: 'choosing' })
  const { data: projects } = useQuery(getProjects)
  const { open } = useFileViewer()

  const copy = () => {
    if (folder === null) return
    setPhase({ at: 'copying' })
    copyAttachmentTo({ conversationId, attachmentId: attachment.id, to: { ownerType: place.ownerType, ownerId: place.ownerId }, folder })
      .then(copied => setPhase({ at: 'done', name: copied.name, path: copied.path }))
      .catch((err: unknown) => setPhase({ at: 'failed', why: actionErrorText(err, `HQ didn't answer, so nothing was copied.`) }))
  }

  if (phase.at === 'failed') {
    return (
      <AttentionDialog
        attention={{ title: `“${attachment.name}” was not copied to ${place.name}`, text: phase.why, retry: copy }}
        // Close goes back to the choice, the folder still picked, to Cancel or pick another.
        onClose={() => setPhase({ at: 'choosing' })}
      />
    )
  }

  const openCopy = (path: string) => {
    const key = place.ownerType === 'project' ? (projects as Array<{ id: string; key: string }> | undefined)?.find(p => p.id === place.ownerId)?.key : undefined
    open({
      kind: 'file', ref: { space: 'place', loc: { ownerType: place.ownerType, ownerId: place.ownerId, workspaceId: null, taskId: null }, path },
      placePath: key ? `/projects/${key}` : null, from: { kind: 'conversation', conversationId },
    })
    onClose()
  }

  if (phase.at === 'done') {
    return (
      <Modal open onClose={onClose} title={`“${attachment.name}” copied`} closeLabel="Close" maxWidth="max-w-md">
        <p role="status" className="text-body text-text-primary">{copiedWords(attachment.name, place.name, folder ?? '', phase.name)}</p>
        <p className="mt-2 text-small text-text-muted">It is an ordinary file of {place.name} now, read by everyone in it. The photo or file stays in this conversation.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
          <Button type="button" onClick={() => openCopy(phase.path)}>Open in {place.name}</Button>
        </div>
      </Modal>
    )
  }

  const choosePlace = (at: number) => { setPlaceAt(at); setFolder(null); setBrowsing(false) }
  return (
    <Modal open onClose={onClose} title={`Copy “${attachment.name}” to…`} closeLabel="Close" maxWidth="max-w-md">
      <p className="text-body text-text-primary">It is copied into a folder you choose, as an ordinary file. The photo or file stays in this conversation.</p>
      {places.length > 1 && (
        <>
          <label htmlFor="copy-place" className="mt-4 block text-small font-medium text-text-primary">Place</label>
          <NativeSelect id="copy-place" className="mt-1.5" value={String(placeAt)} onChange={e => choosePlace(Number(e.currentTarget.value))}>
            {places.map((p, i) => <option key={`${p.ownerType}:${p.ownerId}`} value={i}>{p.name}</option>)}
          </NativeSelect>
        </>
      )}
      <p id="copy-folder" className="mt-4 block text-small font-medium text-text-primary">Folder</p>
      <button type="button" aria-labelledby="copy-folder" aria-expanded={browsing} onClick={() => setBrowsing(!browsing)}
        className={`mt-1.5 flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-body max-sm:h-11 ${FIELD} ${FOCUS_RING}`}>
        <Folder size={16} aria-hidden className="shrink-0 text-text-muted" />
        <span className={`min-w-0 flex-1 truncate ${folder === null ? 'text-text-muted' : 'text-text-primary'}`}>
          {folder === null ? `Choose a folder in ${place.name}…` : `${place.name} › ${folderWords(folder)}`}
        </span>
        <ChevronDown size={16} aria-hidden className="shrink-0 text-text-muted" />
      </button>
      {browsing && <FolderChoice owner={{ ownerType: place.ownerType, ownerId: place.ownerId }} onChoose={f => { setFolder(f); setBrowsing(false) }} />}
      <p className="mt-2 text-small text-text-muted">1 file: {attachment.name}. A name already in the folder gets a number; nothing is replaced.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="button" onClick={copy} disabled={folder === null || phase.at === 'copying'}>{phase.at === 'copying' ? 'Copying…' : 'Copy'}</Button>
      </div>
    </Modal>
  )
}
