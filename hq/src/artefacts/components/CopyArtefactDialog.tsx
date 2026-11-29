import { useState } from 'react'
import { ChevronDown, Folder } from 'lucide-react'
import { copyArtefactTo, getProjects, useQuery } from 'wasp/client/operations'
import { AttentionDialog, Button, FIELD, FOCUS_RING, Modal, NativeSelect } from '@agenthix/ui/primitives'
import { actionErrorText } from '../../conversations/hooks/threadState'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import type { CopyPlace } from '../../conversations/components/attachmentToolsContext'
import { FolderChoice, folderWords } from '../../conversations/components/FolderChoice'
import { copiedFolderWords, copyFolderLine } from '../copyWords'
import type { ArtefactView } from '../rows'

type Phase =
  | { at: 'choosing' }
  | { at: 'copying' }
  | { at: 'failed'; why: string }
  | { at: 'done'; made: string; files: { path: string; as: string }[] }

/** "3 files: index.html, style.css, images/logo.png". */
export function filesLine(files: readonly { path: string }[]): string {
  return `${files.length === 1 ? '1 file' : `${files.length} files`}: ${files.map(f => f.path).join(', ')}`
}

/**
 * Copy to… for an artefact (artefacts spec section 8, *Screens*): the title, the destination folder (nothing chosen
 * until the person picks one, in lane 5d's folder picker), the files it copies, Cancel and Copy; it says the artefact
 * stays. A copy that did not work is the attention dialog in the server's words, with Try again (R3's refusal among
 * them); done, it says where, and any name that was taken.
 */
export function CopyArtefactDialog({ artefact, places, onClose }: { artefact: ArtefactView; places: CopyPlace[]; onClose: () => void }) {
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
    copyArtefactTo({
      artefactId: artefact.id, place: { type: place.ownerType, id: place.ownerId }, folder: folder ? `files/${folder}` : 'files',
    })
      .then(copied => setPhase({ at: 'done', made: copied.folder, files: copied.files }))
      .catch((err: unknown) => setPhase({ at: 'failed', why: actionErrorText(err, "HQ didn't answer, so nothing was copied.") }))
  }

  if (phase.at === 'failed') {
    return (
      <AttentionDialog
        attention={{ title: `“${artefact.title}” was not copied to ${place.name}`, text: phase.why, retry: copy }}
        onClose={() => setPhase({ at: 'choosing' })}
      />
    )
  }

  if (phase.at === 'done') {
    const entry = phase.files.find(f => f.path === artefact.entry) ?? phase.files[0]
    const openCopy = () => {
      if (!entry) return
      const key = place.ownerType === 'project' ? (projects as Array<{ id: string; key: string }> | undefined)?.find(p => p.id === place.ownerId)?.key : undefined
      open({
        kind: 'file', ref: { space: 'place', loc: { ownerType: place.ownerType, ownerId: place.ownerId, workspaceId: null, taskId: null }, path: `${phase.made.replace(/^files\/?/, '')}/${entry.as}` },
        placePath: key ? `/projects/${key}` : place.ownerType === 'user' ? '/space' : null, from: { kind: 'page' },
      })
      onClose()
    }
    return (
      <Modal open onClose={onClose} title={`“${artefact.title}” copied`} closeLabel="Close" maxWidth="max-w-md">
        <p role="status" className="text-body text-text-primary">{copiedFolderWords(place.name, artefact.title, phase.made)}</p>
        <p className="mt-2 text-small text-text-muted">They are ordinary files of {place.name} now, read by everyone in it, in a folder of their own. The artefact stays in this conversation.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
          {entry && <Button type="button" onClick={openCopy}>Open in {place.name}</Button>}
        </div>
      </Modal>
    )
  }

  const choosePlace = (at: number) => { setPlaceAt(at); setFolder(null); setBrowsing(false) }
  return (
    <Modal open onClose={onClose} title={`Copy “${artefact.title}” to…`} closeLabel="Close" maxWidth="max-w-md">
      <p className="text-body text-text-primary">{copyFolderLine(artefact.title)} They are ordinary files; the artefact stays in this conversation.</p>
      {places.length > 1 && (
        <>
          <label htmlFor="copy-artefact-place" className="mt-4 block text-small font-medium text-text-primary">Place</label>
          <NativeSelect id="copy-artefact-place" className="mt-1.5" value={String(placeAt)} onChange={e => choosePlace(Number(e.currentTarget.value))}>
            {places.map((p, i) => <option key={`${p.ownerType}:${p.ownerId}`} value={i}>{p.name}</option>)}
          </NativeSelect>
        </>
      )}
      <p id="copy-artefact-folder" className="mt-4 block text-small font-medium text-text-primary">Folder</p>
      <button type="button" aria-labelledby="copy-artefact-folder" aria-expanded={browsing} onClick={() => setBrowsing(!browsing)}
        className={`mt-1.5 flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-body max-sm:h-11 ${FIELD} ${FOCUS_RING}`}>
        <Folder size={16} aria-hidden className="shrink-0 text-text-muted" />
        <span className={`min-w-0 flex-1 truncate ${folder === null ? 'text-text-muted' : 'text-text-primary'}`}>
          {folder === null ? `Choose a folder in ${place.name}…` : `${place.name} › ${folderWords(folder)}`}
        </span>
        <ChevronDown size={16} aria-hidden className="shrink-0 text-text-muted" />
      </button>
      {browsing && <FolderChoice owner={{ ownerType: place.ownerType, ownerId: place.ownerId }} onChoose={f => { setFolder(f); setBrowsing(false) }} />}
      <p className="mt-2 text-small text-text-muted">{filesLine(artefact.files)}.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="button" onClick={copy} disabled={folder === null || phase.at === 'copying'}>{phase.at === 'copying' ? 'Copying…' : 'Copy'}</Button>
      </div>
    </Modal>
  )
}
