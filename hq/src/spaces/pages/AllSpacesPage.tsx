import { useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { useQuery, getSpaces } from 'wasp/client/operations'
import { Button, EmptyState, FOCUS_RING } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import type { SpaceCard } from '../spaceViewQueries'
import { NewSpaceDialog } from '../components/NewSpaceDialog'
import { spaceHref } from '../../shared/components/sidebar/spaceNav'
import { adminsLine } from '../components/spaceWords'
import { useNoAdmin } from '../components/useNoAdmin'

/** What the viewer has in a space (N8): "A member", "In 1 project", or nothing. */
export function whatYouHave(card: SpaceCard): string | null {
  if (card.kind === 'PERSON') return 'Yours'
  if (card.myRole === 'ADMIN') return 'An admin'
  if (card.myRole) return 'A member'
  const n = card.myProjectCount ?? 0
  return n > 0 ? `In ${n} ${n === 1 ? 'project' : 'projects'}` : null
}

function Card({ card, noAdmin }: { card: SpaceCard; noAdmin: boolean }) {
  const person = card.kind === 'PERSON'
  const has = whatYouHave(card)
  const admins = adminsLine(card.admins, undefined, noAdmin)
  return (
    <Link
      to={spaceHref(card)}
      aria-label={person ? 'Your space' : card.name} data-testid="space-card"
      className={`flex h-full flex-col gap-1 rounded-xl border border-border-subtle bg-card p-4 hover:bg-card-hover ${FOCUS_RING}`}
    >
      <span className="truncate text-body font-medium text-text-primary">{person ? 'Your space' : card.name}</span>
      {person
        ? <span data-testid="space-description" className="line-clamp-2 text-small text-text-secondary">Personal and your other projects. Only you see it.</span>
        : (
          <>
            {card.description && <span data-testid="space-description" className="line-clamp-2 text-small text-text-secondary">{card.description}</span>}
            {admins && <span className="text-small text-text-muted">{admins}</span>}
          </>
        )}
      {has && <span className="mt-auto pt-1 text-small font-medium text-text-secondary">{has}</span>}
    </Link>
  )
}

/** All spaces (N8): every team space for everyone, Your space first; New space (N9) and "No admin" (S8) for org admins only. */
export function AllSpacesPage() {
  const query = useQuery(getSpaces)
  const read = useBackgroundRead(query, { what: 'The spaces' })
  const { isOrgAdmin, hasNoAdmin } = useNoAdmin()
  const [creating, setCreating] = useState(false)
  const cards = (query.data ?? []) as SpaceCard[]
  const teams = cards.filter(c => c.kind === 'TEAM')

  return (
    <AppLayout
      breadcrumbs={[{ label: 'Organisation', href: '/org' }, { label: 'All spaces' }]}
      title="Spaces"
      subtitle="Every space in the organisation. A space groups projects; each project decides who is in it."
      action={isOrgAdmin ? <Button leadingIcon={<Plus size={14} aria-hidden />} onClick={() => setCreating(true)}>New space</Button> : undefined}
    >
      <div className="space-y-4 px-4 py-6 lg:px-8">
        {read.failedWithoutData
          ? read.nudge
          : query.isLoading
            ? <p className="text-small text-text-muted">Loading…</p>
            : (
              <>
                {read.nudge}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 lg:grid-cols-3">
                  {cards.map(c => <Card key={c.id} card={c} noAdmin={hasNoAdmin(c)} />)}
                </div>
                {teams.length === 0 && (
                  <EmptyState variant="inline" title="No team spaces yet." hint={isOrgAdmin ? 'New space makes one.' : undefined} />
                )}
              </>
            )}
      </div>
      {isOrgAdmin && <NewSpaceDialog open={creating} onClose={() => setCreating(false)} />}
    </AppLayout>
  )
}
