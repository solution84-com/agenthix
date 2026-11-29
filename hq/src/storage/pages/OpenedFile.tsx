import { useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FileFacts, FileKind, FileOpenAnswer, SiteFileRef } from '@agenthix/core'
import { FileFrame, withMarkdown, type FileFrameProps, type RendererComments } from '@agenthix/ui/files'
import { mentionInMessage } from '@agenthix/ui/sessions'
import { renderMarkdownIn, type MarkdownEmbedContext } from '../../shared/components/MarkdownMessage'
import { copyText as copy } from '../../shared/copyText'
import { useOpenAnswer, useOpenFile } from '../../files/useOpenFile'
import { mentionReference, referenceOf, type FilesToolKind } from './fileReferences'
import { FileNotThere, FullScreenFile, OpenFailed, stableLink, type NotThere } from './openedFileParts'
import { askToSaveAgain, changedOfAnswer, GONE_WORDS, useActionNotice } from './viewer/fileWords'
import { modifiedMs } from '../../shared/components/markdownEmbed/FileChip'
import { Nudge, ReadNudgesHeld, toast, useAttentionWhen } from '@agenthix/ui/attention'

export interface OpenedFileProps {
  /** The file, as hq's *open* names it; null for one hq opens its own way (a task's attachment, through `source`). */
  file: SiteFileRef | null
  /** What Mention and Copy path give, where it is not the file's own reference (an attachment's). */
  reference?: string
  /** Which tool's folder it is in, for Mention and Copy path. */
  kind: FilesToolKind
  /** The path inside the tool's folder. */
  path: string
  /** Where it lives, above the title: ["Files", "reports"]. */
  breadcrumb: readonly string[]
  /** "‹ data", "‹ QR-1": back to where the person came from; none where the page itself is the way back. */
  back?: { label: string; onBack: () => void }
  /** The address's parameters that name this file, for Copy link: `{ tool: 'files', file: 'reports/q3.pdf' }`. */
  link: Record<string, string | null>
  /** Opens another file of the same place, from a link or an image in a Markdown file. */
  onOpenFile?: (ref: SiteFileRef) => void
  /** The place's address Copy link starts from, where the page is not the place's own (a conversation beside it). */
  linkBase?: string
  /** What a file that isn't there says. By default it was listed, so it "isn't here any more", with the folder it was in. */
  notThere?: NotThere
  /** Opens the folder a file that's gone was in; ‹ back when absent. */
  onOpenFolder?: () => void
  /** The Files tool: ▤ shows the folder beside the file (D1). */
  folderToggle?: FileFrameProps['folderToggle']
  /** A file opened where it was mentioned: ⋯ Show in Files opens its place's Files tool on it. */
  onShowInFiles?: () => void
  /**
   * Where the answer comes from when it is not hq's *open* (a file at a commit, read through Git): `key` names that
   * file and version, so a new key opens it afresh.
   */
  source?: { key: string; open: () => Promise<FileOpenAnswer> }
  /**
   * The file's own full-screen view (artefacts spec section 6) draws the bar: it is handed the actions, from the open
   * answer of this render (a renewed ticket's Download included), and the body to put under it. The frame's own header
   * is the view's to hide; Full screen is left out, since the view is the whole window already.
   */
  inView?: (actions: FileViewActions, body: ReactNode) => ReactNode
  /** In the Files tool: *Comments · n* in the header, opening the file full screen in Comments mode. */
  commentsButton?: { count: number; onOpen: () => void }
  /** In the full-screen view, Comments mode for the renderer of a file of this kind (comments spec section 4). */
  commentsFor?: (kind: FileKind | undefined, fingerprint?: string) => RendererComments | undefined
}

/** What a file's full-screen view puts in its bar, from the one open answer: the file is opened once, not again for the bar. */
export interface FileViewActions {
  /** The file's facts, once hq has answered: the badge's kind. */
  facts?: FileFacts
  /** When it was last changed, from its version. */
  changedAt?: string
  /** Download through the relay; absent while no byte can be fetched. */
  downloadLink?: string
  onCopyLink?: () => void
  onShowInFiles?: () => void
  onMention?: () => void
  /** What the agent reads for the file, for a new conversation that starts with it mentioned. */
  reference?: string
  /** Opens the file again, drawing it as it is now when it changed (comments: *Show the new version*). */
  onReopen?: () => void
}

// The frame's own guard on a link it is handed (`SAFE_LINK` in ui's files): a relay's address, or one of hq's own.
const SAFE_LINK = /^(https?:\/\/|\/(?!\/))/i

function viewActionsOf(answer: FileOpenAnswer | undefined, frame: Pick<FileFrameProps, 'onCopyLink' | 'onShowInFiles' | 'onMention'> & { onReopen?: () => void }, reference: string | null): FileViewActions {
  const held = answer && (answer.state === 'ready' || answer.state === 'no-files-address') ? answer : null
  const ms = held ? modifiedMs(held.facts.version) : null
  const link = held?.downloadLink
  return {
    facts: held?.facts,
    ...(ms !== null ? { changedAt: new Date(ms).toISOString() } : {}),
    ...(link && SAFE_LINK.test(link) ? { downloadLink: link } : {}),
    onCopyLink: frame.onCopyLink, onShowInFiles: frame.onShowInFiles, onMention: frame.onMention,
    ...(reference ? { reference } : {}),
    ...(held && frame.onReopen ? { onReopen: frame.onReopen } : {}),
  }
}

function embedPlace(file: SiteFileRef | null, path: string): Pick<MarkdownEmbedContext, 'place' | 'folder'> | null {
  if (!file) return null
  switch (file.space) {
    case 'place': return { place: { space: 'place', loc: file.loc }, folder: path.split('/').slice(0, -1).join('/') }
    // The deprecated artefact space opens nothing (`files/openFileDeps.ts`), so it has no place to resolve in.
    case 'artefact': return null
    case 'knowledge': return { place: { space: 'knowledge', owner: file.owner }, folder: path.split('/').slice(0, -1).join('/') }
  }
}

/**
 * A file opened (spec part 2, *The frame*): hq opens it through its *open* action, and ui's frame draws it with the
 * renderer for its kind, Markdown through `MarkdownMessage` with the place's images embedded. hq supplies the one
 * header's actions — Copy link, Copy path, Mention, Show in Files, Full screen — and Ask the agent for a file that
 * can't be opened for the person's safety. The same component draws a file in the Files tool and in the file viewer.
 */
export function OpenedFile(props: OpenedFileProps) {
  const { file, kind, path, breadcrumb, back, link } = props
  const { source } = props
  const throughHq = useOpenFile(source ? null : file)
  const own = useOpenAnswer(source?.key ?? '', source?.open ?? null)
  const { answer, error, reopen } = source ? own : throughHq
  const held = useContext(ReadNudgesHeld)
  // A copy that worked says nothing; one that did not leaves the words to copy by hand, in the dialog.
  const [notice, say] = useActionNotice()
  const copyFailed = useAttentionWhen(notice ? `It could not be copied. Select and copy it here: ${notice}` : null, { kind: 'alert', title: 'Copy it by hand' })
  const [full, setFull] = useState(false)
  const onOpenFile = useRef(props.onOpenFile)
  onOpenFile.current = props.onOpenFile
  const name = path.split('/').pop() ?? path
  // What the agent sees: a workspace's file is under `workspaces/<id>/`, not `files/`.
  const reference = props.reference ?? (file ? referenceOf(file) ?? mentionReference(kind, path) : null)

  // A file with no folder of its own (an attachment) resolves no images or links in its Markdown.
  const embedded = embedPlace(file, path)
  const placeKey = embedded ? JSON.stringify(embedded.place) : ''
  const folder = embedded?.folder ?? ''
  const canOpen = !!props.onOpenFile
  const registry = useMemo(
    () => withMarkdown(renderMarkdownIn(placeKey ? {
      place: JSON.parse(placeKey) as MarkdownEmbedContext['place'],
      folder,
      onOpen: canOpen ? ref => onOpenFile.current?.(ref) : undefined,
    } : undefined)),
    [placeKey, folder, canOpen],
  )

  // A copy that worked is said in a toast, since nothing on screen shows it; one that did not hands the words over.
  const copyThen = async (words: string, copied: string) => {
    if (await copy(words)) toast(copied)
    else say(words)
  }
  // No message box is open beside the file (the conversations list): keep the words where they can be pasted.
  const intoMessage = async (words: string, copied: string) => {
    if (mentionInMessage(words)) return
    await copyThen(words, copied)
  }

  const inView = props.inView
  if (error && !answer) {
    const failed = <OpenFailed name={name} error={error} back={inView ? undefined : back} onRetry={reopen} />
    return inView ? <>{inView(viewActionsOf(undefined, {}, reference), failed)}</> : failed
  }

  if (answer?.state === 'not-found') {
    const where = breadcrumb.join(' › ')
    const notThere = props.notThere ?? {
      words: where ? `${GONE_WORDS} It was in ${where}.` : GONE_WORDS,
      action: where && (props.onOpenFolder ?? back) ? { label: `Open ${breadcrumb[breadcrumb.length - 1]}`, onAction: props.onOpenFolder ?? back!.onBack } : undefined,
    }
    const gone = <FileNotThere name={name} breadcrumb={breadcrumb} back={inView ? undefined : back} notThere={notThere} />
    return inView ? <>{inView(viewActionsOf(undefined, {}, reference), gone)}</> : gone
  }

  // A renewal that failed: the file stays, and a quiet line says it could not be opened again.
  function renewFailedNudge() {
    return error && answer && !held && (
      <div className="px-4 py-1"><Nudge place="meta" action={{ label: 'Try again', onClick: reopen }}>This file could not be opened again, so Download may stop working.</Nudge></div>
    )
  }

  const frame: FileFrameProps = {
    answer, name, breadcrumb, registry,
    changed: changedOfAnswer(answer),
    onMention: reference ? () => void intoMessage(reference, 'Copied') : undefined,
    // A file with no address of its own to link to (one of a task in Your space) has no Copy link.
    onCopyLink: Object.values(link).some(Boolean) ? async () => {
      await copyThen(stableLink(link, props.linkBase), 'Link copied')
    } : undefined,
    onCopyPath: reference ? () => copyThen(reference, 'Path copied') : undefined,
    onShowInFiles: props.onShowInFiles,
    onAsk: reference ? () => void intoMessage(askToSaveAgain(reference), 'Copied the request') : undefined,
    onReopen: reopen,
  }
  if (inView) {
    const renewNudge = renewFailedNudge()
    // The bar says when it changed; the facts line under it keeps the kind, the size and how much is shown.
    const facts = answer && (answer.state === 'ready' || answer.state === 'no-files-address') ? answer.facts : undefined
    return <>{inView(viewActionsOf(answer, frame, reference), <>{copyFailed}{renewNudge}<FileFrame {...frame} changed={undefined} comments={props.commentsFor?.(facts?.kind, facts?.fingerprint)} /></>)}</>
  }
  if (full) {
    // In the Files tool full screen hides the folder: Show in Files puts the file back with its folder beside it.
    const toggle = props.folderToggle
    const showInFiles = props.onShowInFiles ?? (toggle ? () => { setFull(false); if (!toggle.shown) toggle.onToggle() } : undefined)
    return <>{copyFailed}<FullScreenFile frame={{ ...frame, onShowInFiles: showInFiles }} onClose={() => setFull(false)} /></>
  }
  const renewFailed = renewFailedNudge()
  return <>{copyFailed}{renewFailed}<FileFrame {...frame} back={back} folderToggle={props.folderToggle} onFullScreen={() => setFull(true)} commentsButton={props.commentsButton} /></>
}
