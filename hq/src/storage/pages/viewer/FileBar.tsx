import { useEffect, useState } from 'react'
import { AtSign, ChevronLeft, Download, FileText, FolderInput, FolderOpen, Link2, MessageSquare, MessageSquareText, MoreHorizontal, X } from 'lucide-react'
import { MenuHeading, OPENS_MENU, PopSheet } from '@agenthix/ui/primitives'
import { MenuItem } from '../../../artefacts/components/ArtefactMenu'
import {
  BADGE, BAR_BUTTON, BAR_HEADER, BAR_TITLE, chatLabelOf, CommentsButton, Count, LINK, PHONE_BACK, PHONE_HEADER, PHONE_ICON, PRESSED,
  type CommentsBarButton,
} from '../../../artefacts/components/viewBarParts'
import { agoWords } from '../../../artefacts/artefactWords'
import type { FileViewWhere } from './ViewerFile'
import type { AttachmentBarMenu } from './attachmentBar'

export type FileBarProps = {
  name: string
  /** "File · Markdown"; "File" until hq has said what kind it is. */
  badge: string
  where: FileViewWhere | null
  /** When it last changed, where it is known: said as "2 h ago". */
  changedAt?: string
  /** An attachment's "added by Mia · 24 Nov, 10:52", said in place of when it changed. */
  added?: string
  downloadLink?: string
  chat: { on: boolean; count: number; onToggle: () => void }
  /** *Comments · n*, for a file that takes comments. */
  comments?: CommentsBarButton
  menu: { onCopyLink?: () => void; onShowInFiles?: () => void; onMention?: () => void } & AttachmentBarMenu
  onClose: () => void
  phone: boolean
}

/** "2 h ago", kept current while the view is open. */
function useAgo(iso: string | undefined): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return agoWords(iso ?? null, now)
}

/**
 * ⋯ of a file (artefacts spec section 6): Copy link, Show in Files, Mention; an attachment's Copy to <place>… and
 * Message <agent>…; on a phone Download too, with the name heading the sheet.
 */
function FileMoreMenu({ name, menu, download, phone }: { name: string; menu: FileBarProps['menu']; download?: string; phone: boolean }) {
  const [open, setOpen] = useState(false)
  const pick = (action: () => void) => () => { setOpen(false); action() }
  const any = menu.onCopyLink || menu.onShowInFiles || menu.onMention || menu.onCopy || menu.onMessage || (phone && download)
  if (!any) return null
  return (
    <div className="relative">
      <button type="button" aria-label="More" title="More" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={phone ? `${PHONE_ICON} ${OPENS_MENU}` : `${BAR_BUTTON} w-9 justify-center px-0 ${OPENS_MENU}`}>
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && (
        <PopSheet label={name} onClose={() => setOpen(false)} width="sm:w-60">
          <div className="sm:hidden"><MenuHeading label={name} /></div>
          {phone && download && <MenuItem icon={<Download size={14} />} label="Download" onClick={pick(() => { window.location.assign(download) })} />}
          {menu.onCopyLink && <MenuItem icon={<Link2 size={14} />} label="Copy link" onClick={pick(menu.onCopyLink)} />}
          {menu.onShowInFiles && <MenuItem icon={<FolderOpen size={14} />} label="Show in Files" onClick={pick(menu.onShowInFiles)} />}
          {menu.onMention && <MenuItem icon={<AtSign size={14} />} label="Mention" hint="In the message you are writing" onClick={pick(menu.onMention)} />}
          {menu.onCopy && <MenuItem icon={<FolderInput size={14} />} label={menu.onCopy.label} hint={menu.onCopy.hint} onClick={pick(menu.onCopy.onPick)} />}
          {menu.onMessage && <MenuItem icon={<MessageSquareText size={14} />} label={menu.onMessage.label} onClick={pick(menu.onMessage.onPick)} />}
        </PopSheet>
      )}
    </div>
  )
}

/** ▤ File · Markdown: the category and the kind in words, with the chip's icon; never colour alone. */
function Badge({ words }: { words: string }) {
  return (
    <span className={BADGE} data-testid="file-badge">
      <FileText size={14} aria-hidden className="text-text-secondary" />{words}
    </span>
  )
}

/** "in Storefront › plans · 2 h ago", the folder a link to it in Files. */
function Where({ where, ago }: { where: FileViewWhere | null; ago: string }) {
  if (!where?.words && !ago) return null
  return (
    <span className="min-w-0 truncate text-small text-text-muted">
      {where?.words && <>in {where.onOpen ? <button type="button" onClick={where.onOpen} className={LINK}>{where.words}</button> : where.words}</>}
      {where?.words && ago && <span aria-hidden> · </span>}
      {ago}
    </span>
  )
}

/** Download through the relay: a link styled as the bar's button, or the button greyed while no byte can be fetched. */
function DownloadButton({ link }: { link?: string }) {
  const inner = <><Download size={16} aria-hidden className="text-text-secondary" /><span>Download</span></>
  if (!link) return <button type="button" disabled className={BAR_BUTTON}>{inner}</button>
  return <a href={link} className={BAR_BUTTON}>{inner}</a>
}

/**
 * The file's bar in the full-screen view (artefacts spec section 6, the reference's 01 C): the artefact's bar, with a
 * file's actions. Close, the name, the badge, where it lives and when it changed, then Download, Chat and ⋯ (Copy link,
 * Show in Files, Mention). Comments · n joins them with comments (phase 6). On a phone, Back at the top left, Chat and
 * ⋯ beside it, the name under them, then the badge.
 */
export function FileBar(p: FileBarProps) {
  const changed = useAgo(p.changedAt)
  const ago = p.added ?? changed
  const chatLabel = chatLabelOf(p.chat.count)
  if (p.phone) {
    return (
      <header className={PHONE_HEADER} data-testid="file-bar">
        <div className="flex items-center gap-1">
          <button type="button" onClick={p.onClose} className={PHONE_BACK}>
            <ChevronLeft size={16} aria-hidden /><span>Back</span>
          </button>
          <span className="flex-1" />
          {p.comments && <CommentsButton comments={p.comments} phone />}
          <button type="button" aria-label={chatLabel} aria-pressed={p.chat.on} onClick={p.chat.onToggle} className={`${PHONE_ICON} ${p.chat.on ? PRESSED : ''}`}>
            <MessageSquare size={18} aria-hidden /><Count n={p.chat.count} phone />
          </button>
          <FileMoreMenu name={p.name} menu={p.menu} download={p.downloadLink} phone />
        </div>
        <h1 className="truncate px-2 text-h3 font-medium text-text-primary">{p.name}</h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pt-1">
          <Badge words={p.badge} />
          <Where where={p.where} ago={ago} />
        </div>
      </header>
    )
  }
  return (
    <header className={BAR_HEADER} data-testid="file-bar">
      <button type="button" onClick={p.onClose} className={BAR_BUTTON}>
        <X size={16} aria-hidden className="text-text-secondary" /><span>Close</span>
      </button>
      <h1 className={BAR_TITLE}>{p.name}</h1>
      <Badge words={p.badge} />
      <Where where={p.where} ago={ago} />
      <span className="flex-1" />
      <div className="flex shrink-0 items-center gap-2">
        {p.comments && <CommentsButton comments={p.comments} phone={false} />}
        <DownloadButton link={p.downloadLink} />
        <button type="button" aria-label={chatLabel} aria-pressed={p.chat.on} onClick={p.chat.onToggle} className={`${BAR_BUTTON} ${p.chat.on ? PRESSED : ''}`}>
          <MessageSquare size={16} aria-hidden className="text-text-secondary" /><span>Chat</span><Count n={p.chat.count} />
        </button>
        <FileMoreMenu name={p.name} menu={p.menu} phone={false} />
      </div>
    </header>
  )
}
