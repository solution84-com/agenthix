import { useState, type ReactNode } from 'react'
import {
  ChevronLeft, ChevronRight, Download, FileText, Files, FolderInput, MessageSquare, MoreHorizontal, Share, Trash2, X,
} from 'lucide-react'
import { DISABLED, FOCUS_RING, MenuHeading, OPENS_MENU, PopSheet } from '@agenthix/ui/primitives'
import type { ArtefactView } from '../rows'
import { fileBadgeWords, kindWords } from '../artefactWords'
import { ArtefactKindIcon } from './ArtefactCard'
import { MenuItem } from './ArtefactMenu'
import {
  BADGE, BAR_BUTTON, BAR_HEADER, BAR_TITLE, chatLabelOf, CommentsButton, Count, LINK, PHONE_BACK, PHONE_HEADER, PHONE_ICON, PRESSED,
  type CommentsBarButton,
} from './viewBarParts'

export type BarMenu = {
  files: readonly { path: string }[]
  onOpenFile: (path: string) => void
  /** Copy to…, in the menu only on a phone, where the bar has no room for it. */
  copy?: { label: string; onCopy: () => void }
  /** Share…, in the menu only on a phone, as Copy to… is. */
  share?: { onShare: () => void }
  download?: { hint: string; onDownload: () => void }
  onDelete?: () => void
  /** Where a deleted one is kept, when it is not Recently deleted. */
  deleteHint?: string
}

/**
 * The view's ⋯ (artefacts spec *Screens*): Files (n), whose list opens one of them in this view; Download, one file;
 * Delete, kept in Recently deleted for 30 days. On a phone a sheet headed by the title, with Copy to… in it.
 */
export function MoreMenu({ title, menu, phone }: { title: string; menu: BarMenu; phone: boolean }) {
  const [open, setOpen] = useState<'menu' | 'files' | null>(null)
  const pick = (action: () => void) => () => { setOpen(null); action() }
  return (
    <div className="relative">
      <button type="button" aria-label="More" title="More" aria-haspopup="menu" aria-expanded={open !== null}
        onClick={() => setOpen(open ? null : 'menu')}
        className={phone ? `${PHONE_ICON} ${OPENS_MENU}` : `${BAR_BUTTON} w-9 justify-center px-0 ${OPENS_MENU}`}>
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open === 'menu' && (
        <PopSheet label={title} onClose={() => setOpen(null)} width="sm:w-64">
          <div className="sm:hidden"><MenuHeading label={title} /></div>
          <MenuItem icon={<Files size={14} />} label={`Files (${menu.files.length})`} hint={menu.files.map(f => f.path).join(', ')} onClick={() => setOpen('files')} />
          {menu.copy && <MenuItem icon={<FolderInput size={14} />} label={menu.copy.label} hint="Into a folder, or the project's artefacts" onClick={pick(menu.copy.onCopy)} />}
          {menu.share && <MenuItem icon={<Share size={14} />} label="Share…" hint="Into the main conversation, every file" onClick={pick(menu.share.onShare)} />}
          {menu.download && <MenuItem icon={<Download size={14} />} label="Download" hint={menu.download.hint} onClick={pick(menu.download.onDownload)} />}
          {menu.onDelete && <MenuItem icon={<Trash2 size={14} />} label="Delete" hint={menu.deleteHint ?? 'Kept in Recently deleted for 30 days'} danger separator onClick={pick(menu.onDelete)} />}
        </PopSheet>
      )}
      {open === 'files' && (
        <PopSheet label={`Files of ${title}`} onClose={() => setOpen(null)} width="sm:w-64">
          <MenuHeading label={`Files (${menu.files.length})`} onBack={() => setOpen('menu')} backLabel="Back to the menu" />
          {menu.files.map(f => (
            <MenuItem key={f.path} icon={<FileText size={14} />} label={f.path} onClick={pick(() => menu.onOpenFile(f.path))} />
          ))}
        </PopSheet>
      )}
    </div>
  )
}

/** ‹ 1 of 3 ›: the conversation's artefacts in the order they were first shown. */
function Pager({ at, total, onStep, phone }: { at: number; total: number; onStep: (by: -1 | 1) => void; phone: boolean }) {
  const b = `inline-flex ${phone ? 'h-11 w-9' : 'h-9 w-8'} items-center justify-center text-text-secondary not-disabled:hover:bg-surface-hover not-disabled:hover:text-text-primary ${DISABLED} ${FOCUS_RING}`
  return (
    <div className="inline-flex shrink-0 items-center rounded-lg border border-border bg-button-secondary" title="Artefacts in this conversation, in the order they were first shown">
      <button type="button" aria-label="Previous artefact" disabled={at <= 1} onClick={() => onStep(-1)} className={`${b} rounded-l-lg`}><ChevronLeft size={16} aria-hidden /></button>
      <span className="whitespace-nowrap px-1 text-small tabular-nums text-text-secondary">{at} of {total}</span>
      <button type="button" aria-label="Next artefact" disabled={at >= total} onClick={() => onStep(1)} className={`${b} rounded-r-lg`}><ChevronRight size={16} aria-hidden /></button>
    </div>
  )
}

/** ✦ Artefact · Page, or ▤ File · CSS for one of its files: the category and the kind in words, with the card's icon. */
export function Badge({ view, file }: { view: Pick<ArtefactView, 'kind'>; file?: string }) {
  return (
    <span className={BADGE} data-testid="artefact-badge">
      {file ? <FileText size={14} aria-hidden className="text-text-secondary" /> : <ArtefactKindIcon kind={view.kind} size={14} className="text-text-secondary" />}
      {file ? fileBadgeWords(file) : `Artefact · ${kindWords(view.kind)}`}
    </span>
  )
}

export type BarProps = {
  view: ArtefactView
  /** One of its files, opened from Files (n): it is named, badged as a file, with Back to the artefact. */
  file?: string
  onBackToArtefact?: () => void
  conversationTitle: string | null
  onOpenConversation: () => void
  updated: ReactNode
  pager: { at: number; total: number; onStep: (by: -1 | 1) => void } | null
  copy?: { label: string; onCopy: () => void }
  /** Share…, for an artefact of a place's channel (artefacts spec section 9). */
  share?: { onShare: () => void }
  chat: { on: boolean; count: number; onToggle: () => void }
  /** *Comments · n*. */
  comments?: CommentsBarButton
  menu: BarMenu
  onClose: () => void
  phone: boolean
  /** The artefact's pin, right of its title (navigation, places.md L12); none on one of its files. */
  pin?: ReactNode
}

/** "made in Launch plan · Updated just now": a link to the conversation that made it, never colour alone. */
function Where({ title, onOpen, updated, file, artefact }: { title: string | null; onOpen: () => void; updated: ReactNode; file?: string; artefact: string }) {
  return (
    <span className="min-w-0 truncate text-small text-text-muted">
      {file ? <>in {artefact}</> : <>made in <button type="button" onClick={onOpen} className={LINK}>{title || 'its conversation'}</button></>}
      {updated && <><span aria-hidden> · </span>{updated}</>}
    </span>
  )
}

/**
 * The view's one bar (artefacts spec section 6, *Screens*): Close, the title, the badge, where it was made and when it
 * changed, ‹ 1 of 3 ›, then Copy to…, Share… (an artefact of a place's channel), Chat and ⋯ in one row. No app navigation: the rest of the window is the artefact.
 * On a phone, Back at the top left, Chat and ⋯ beside it, the title and the pager under them, then the badge.
 */
export function ArtefactBar(p: BarProps) {
  const title = p.file ? p.file.split('/').pop() ?? p.file : p.view.title
  const chatLabel = chatLabelOf(p.chat.count)
  const pin = p.file ? undefined : p.pin
  const back = p.file && p.onBackToArtefact
    ? { label: 'Back to the artefact', on: p.onBackToArtefact }
    : { label: p.phone ? 'Back' : 'Close', on: p.onClose }
  if (p.phone) {
    return (
      <header className={PHONE_HEADER} data-testid="artefact-bar">
        <div className="flex items-center gap-1">
          <button type="button" onClick={back.on} className={PHONE_BACK}>
            <ChevronLeft size={16} aria-hidden /><span>Back</span>
          </button>
          <span className="flex-1" />
          {p.comments && <CommentsButton comments={p.comments} phone />}
          <button type="button" aria-label={chatLabel} aria-pressed={p.chat.on} onClick={p.chat.onToggle} className={`${PHONE_ICON} ${p.chat.on ? PRESSED : ''}`}>
            <MessageSquare size={18} aria-hidden /><Count n={p.chat.count} phone />
          </button>
          <MoreMenu title={p.view.title} menu={{ ...p.menu, copy: p.copy, share: p.share }} phone />
        </div>
        <div className="flex items-center gap-2 px-2">
          <h1 className={`min-w-0 truncate text-h3 font-medium text-text-primary ${pin ? '' : 'flex-1'}`}>{title}</h1>
          {pin && <>{pin}<span className="flex-1" /></>}
          {p.pager && !p.file && <Pager {...p.pager} phone />}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pt-1">
          <Badge view={p.view} file={p.file} />
          <Where title={p.conversationTitle} onOpen={p.onOpenConversation} updated={p.updated} file={p.file} artefact={p.view.title} />
        </div>
      </header>
    )
  }
  return (
    <header className={BAR_HEADER} data-testid="artefact-bar">
      <button type="button" onClick={back.on} className={BAR_BUTTON}>
        {p.file ? <ChevronLeft size={16} aria-hidden className="text-text-secondary" /> : <X size={16} aria-hidden className="text-text-secondary" />}
        <span>{back.label}</span>
      </button>
      <h1 className={BAR_TITLE}>{title}</h1>
      {pin}
      <Badge view={p.view} file={p.file} />
      <Where title={p.conversationTitle} onOpen={p.onOpenConversation} updated={p.updated} file={p.file} artefact={p.view.title} />
      <span className="flex-1" />
      {p.pager && !p.file && <Pager {...p.pager} phone={false} />}
      <div className="flex shrink-0 items-center gap-2">
        {p.comments && <CommentsButton comments={p.comments} phone={false} />}
        {p.copy && (
          <button type="button" onClick={p.copy.onCopy} className={BAR_BUTTON}>
            <FolderInput size={16} aria-hidden className="text-text-secondary" /><span>Copy to…</span>
          </button>
        )}
        {p.share && (
          <button type="button" onClick={p.share.onShare} className={BAR_BUTTON}>
            <Share size={16} aria-hidden className="text-text-secondary" /><span>Share…</span>
          </button>
        )}
        <button type="button" aria-label={chatLabel} aria-pressed={p.chat.on} onClick={p.chat.onToggle} className={`${BAR_BUTTON} ${p.chat.on ? PRESSED : ''}`}>
          <MessageSquare size={16} aria-hidden className="text-text-secondary" /><span>Chat</span><Count n={p.chat.count} />
        </button>
        <MoreMenu title={p.view.title} menu={p.menu} phone={false} />
      </div>
    </header>
  )
}
