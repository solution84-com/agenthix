/** What each task that needs someone says under its title: a pill, then the reason. Pure, so the wording is tested on its own. */
import { plainReason } from '@agenthix/ui/tasks'
import type { PillTone } from '@agenthix/ui/primitives'
import { heldForPersonWords } from '../../components/useTaskPerson'
import { sinceWords } from '../../place/overview/overviewWords'
import type { NeedRow } from '../needs'

export type RowWords = { pill: string; tone: PillTone; why: string }

const sentence = (text: string) => (text.charAt(0).toUpperCase() + text.slice(1)).replace(/\.$/, '')
const agentOf = (row: { agent: { name: string } | null }) => row.agent?.name ?? 'Its agent'
/** "Avery's" beside what is somebody else's to settle. */
const theirs = (row: NeedRow) => (row.mine ? null : `for ${row.whose}`)

function reason(row: NeedRow): RowWords {
  switch (row.kind) {
    case 'asks': return { pill: 'Blocks work', tone: 'warning', why: row.ask === 'approval' ? `${agentOf(row)} asks for ${row.mine ? 'your' : `${row.whose}’s`} okay` : `${agentOf(row)} asked ${row.mine ? 'you' : row.whose} something` }
    case 'limit': return { pill: 'Stopped', tone: 'warning', why: row.why ? sentence(plainReason(row.why)) : `${agentOf(row)} stopped at its limit` }
    case 'lostAccess': return { pill: 'Waiting', tone: 'neutral', why: heldForPersonWords(row.person.name, row.worksHere) }
    case 'reported': return { pill: 'Waiting', tone: 'warning', why: `${row.agentName} needs ${row.mine ? 'you' : row.whose}${row.where ? ` · ${row.where}` : ''}` }
    case 'failed': return { pill: 'Failed', tone: 'danger', why: row.why ? sentence(plainReason(row.why)) : `${agentOf(row)}’s run failed` }
    case 'noAgent': return { pill: 'Couldn’t start', tone: 'warning', why: 'It has no agent' }
    case 'notStarted': return { pill: 'Couldn’t start', tone: 'warning', why: sentence(plainReason(row.why)) }
    case 'held': return { pill: 'Waiting', tone: 'neutral', why: row.changedBy ? `${row.changedBy} changed what it says` : row.mine ? 'You own it now, and haven’t read it' : `For ${row.whose}, its new owner, to read it` }
  }
}

export function needWords(row: NeedRow, now: Date): RowWords {
  const said = reason(row)
  const whose = row.kind === 'asks' || row.kind === 'reported' || row.kind === 'lostAccess' || (row.kind === 'held' && row.changedBy === null) ? null : theirs(row)
  return { ...said, why: [said.why, whose, 'since' in row ? sinceWords(row.since, now) : null].filter(Boolean).join(' · ') }
}
