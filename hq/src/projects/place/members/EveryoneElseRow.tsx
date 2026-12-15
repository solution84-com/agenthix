import { Globe } from 'lucide-react'
import { Link } from 'react-router'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { accessWords, type AccessLevel } from '../../screen/accessWords'
import { MEMBER_GRID } from './MemberRows'
import { ROLE_WORD } from './memberWords'

/**
 * The list's last row: everyone who sees the project's tasks without having been added (adr-0232), as a group and never
 * by name. They are its Viewers; who they are is chosen in Settings. None where only its people see it.
 */
export function EveryoneElseRow({ level, spaceName, settingsHref }: {
  level: AccessLevel
  /** Its space by name, once read. */
  spaceName?: string | null
  /** Set for who may change it. */
  settingsHref?: string
}) {
  if (level === 'PRIVATE') return null
  return (
    <li className={`py-2 ${MEMBER_GRID}`} data-testid="member-everyone-else">
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-chip text-text-secondary"><Globe size={15} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-medium text-text-primary max-sm:whitespace-normal">{accessWords(level, spaceName).name}</p>
          <p className="truncate text-small text-text-muted">
            {settingsHref ? <Link to={settingsHref} className={`relative rounded text-link hover:underline max-sm:after:absolute max-sm:after:-inset-3 max-sm:after:content-[''] ${FOCUS_RING}`}>Set in Settings</Link> : 'Set in Settings'}
          </p>
        </div>
      </div>
      <p className="text-small text-text-primary">{ROLE_WORD.VIEWER}</p>
      <span className="hidden sm:block" /><span />
    </li>
  )
}
