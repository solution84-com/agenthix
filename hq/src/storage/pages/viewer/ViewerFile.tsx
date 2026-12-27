import { useMemo, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useQuery, getFileFacts, getProjects, openConversationAttachment } from 'wasp/client/operations'
import type { FileKind, FileOpenAnswer, SiteFileRef } from '@agenthix/core'
import type { RendererComments } from '@agenthix/ui/files'
import { writeTaskReference } from '../../../shared/taskReferences'
import type { FileFactsAnswer } from '../../../files/fileFactsAnswer'
import { OpenedFile, type FileViewActions } from '../OpenedFile'
import type { NotThere } from '../openedFileParts'
import type { ViewerTarget } from './viewerAddress'
import { noFileAt } from './fileWords'
import {
  breadcrumbOf, filesAddressOf, filesTwinOf, folderAddressOf, linkOf, pathOf, whereOf,
} from './viewerFileParts'

type FileTarget = Extract<ViewerTarget, { kind: 'file' }>
type AttachmentTarget = Extract<ViewerTarget, { kind: 'attachment' }>
type Back = { label: string; onBack: () => void }

/** What the file's full-screen view's bar shows besides its actions: where the file lives, and a way to its folder. */
export type FileViewWhere = { words: string; onOpen?: () => void }

/** The full-screen view's bar and body for this file (artefacts spec section 6); without it, the file viewer's frame. */
export type InFileView = (actions: FileViewActions & { where: FileViewWhere | null }, body: ReactNode) => ReactNode

/** The file a target names, in the one frame every file opens in, with ‹ back to where the person came from. */
type CommentsFor = (kind: FileKind | undefined, fingerprint?: string) => RendererComments | undefined

export function ViewerFile({ target, back, onOpen, inView, commentsFor }: {
  target: ViewerTarget
  back: Back
  /** Opens another file in the viewer, from a link or an image in this one. */
  onOpen: (target: ViewerTarget) => void
  inView?: InFileView
  commentsFor?: CommentsFor
}) {
  if (target.kind === 'attachment') return <ViewerAttachment target={target} back={back} inView={inView} commentsFor={commentsFor} />
  // An artefact is drawn by its own full-screen view, never in this frame.
  if (target.kind === 'artefact' || target.kind === 'placeArtefact') return null
  return <ViewerPlaceFile target={target} back={back} onOpen={onOpen} inView={inView} commentsFor={commentsFor} />
}

function ViewerPlaceFile({ target, back, onOpen, inView, commentsFor }: { target: FileTarget; back: Back; onOpen: (target: ViewerTarget) => void; inView?: InFileView; commentsFor?: CommentsFor }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { ref } = target
  const path = pathOf(ref)
  const twin = filesTwinOf(target)
  // A task's working file asked for by a path that names nothing may be the place's own file of the same path.
  const { data: twinFacts } = useQuery(getFileFacts, twin ? { files: [twin] } : undefined, { enabled: !!twin })
  const twinThere = (twinFacts?.answers as FileFactsAnswer[] | undefined)?.[0]?.state === 'ready'
  const link = linkOf(target)
  const showInFiles = filesAddressOf(target)
  const folderAddress = folderAddressOf(target)
  const projectName = useProjectName(ref)
  const breadcrumb = breadcrumbOf(target, { project: projectName, page: pathname })

  // Opened where it was mentioned, a missing file may never have been there: say what was asked for, not that it went.
  const notThere: NotThere = {
    words: noFileAt(path, whereOf(target, { project: projectName })),
    action: twin && twinThere
      ? { label: `Open Files › ${path.split('/').join(' › ')}`, onAction: () => onOpen({ ...target, ref: twin }) }
      : folderAddress
        ? { label: `Open ${breadcrumb[breadcrumb.length - 1]}`, onAction: () => navigate(folderAddress) }
        : undefined,
  }
  const openNext = (next: SiteFileRef) => onOpen({ ...target, ref: next })
  // "in Storefront › Files › plans", its place always named, since the view covers the page: the folder in Files, where
  // it has one there; a task's own file is named, not linked.
  const where: FileViewWhere = { words: breadcrumbOf(target, { project: projectName }).join(' › '), ...(folderAddress ? { onOpen: () => navigate(folderAddress) } : {}) }

  return (
    <OpenedFile
      key={JSON.stringify(ref)}
      file={ref} kind={ref.space === 'knowledge' ? 'knowledge' : 'files'}
      path={path} breadcrumb={breadcrumb} back={back}
      link={link?.names ?? {}} linkBase={link?.base} onOpenFile={openNext} notThere={notThere}
      onShowInFiles={showInFiles ? () => navigate(showInFiles) : undefined}
      inView={inView && ((actions, body) => inView({ ...actions, where }, body))}
      commentsFor={commentsFor}
    />
  )
}

/** The name of the project whose own files a file is in, so a file that isn't there says where it was looked for. */
function useProjectName(ref: SiteFileRef): string | undefined {
  const projectId = ref.space === 'place' && ref.loc.ownerType === 'project' && !ref.loc.taskId && !ref.loc.workspaceId
    ? ref.loc.ownerId
    : null
  const { data } = useQuery(getProjects, undefined, { enabled: !!projectId })
  return projectId ? data?.find(p => p.id === projectId)?.name : undefined
}

/** A photo or file a person added to a conversation (adr-0203): opened through hq's relay on a ticket for this reader. */
function ViewerAttachment({ target, back, inView, commentsFor }: { target: AttachmentTarget; back: Back; inView?: InFileView; commentsFor?: CommentsFor }) {
  const source = useMemo(
    () => ({
      key: `attachment:${target.conversationId}:${target.id}`,
      open: async () => (await openConversationAttachment({ conversationId: target.conversationId, attachmentId: target.id })) as FileOpenAnswer,
    }),
    [target.conversationId, target.id],
  )
  return (
    <OpenedFile
      key={target.id}
      file={null} kind="files" path={target.name}
      breadcrumb={['Photos and files']} back={back}
      link={{}} source={source}
      notThere={{ words: 'This photo or file is not in the conversation any more.' }}
      inView={inView && ((actions, body) => inView({ ...actions, where: { words: 'Photos and files' } }, body))}
      commentsFor={commentsFor}
    />
  )
}
