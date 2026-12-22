import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { rootCrumbFor } from '../../admin/adminCrumbs'
import { teamsBase } from '../../admin/adminPaths'
import { useQuery, useAction, getTeam, getUserSettings, deleteTeam } from 'wasp/client/operations'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { IdentityHero } from '../components/IdentityHero'
import { MoreMenu } from '../components/menus'
import { AddToProjectDialog } from '../components/teams/AddToProjectDialog'
import { TeamDialog } from '../components/teams/TeamDialog'
import { TeamMembers } from '../components/teams/TeamMembers'
import { TeamWorksIn } from '../components/teams/TeamWorksIn'
import { PicturePicker } from '../../shared/pictures/picker'
import { useSavePictures } from '../../shared/pictures/picker/useSavePictures'
import { BUTTON_SECONDARY, ConfirmDialog } from '@agenthix/ui/primitives'
import { useAttentionWhen, useBackgroundRead } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../shared/failureWords'
import { RecordNotFoundPage } from '../../notFound/RecordNotFoundPage'
import { saysNotFound } from '../../notFound/notFoundWords'

const BUTTON = `px-3 py-1.5 text-body rounded-lg font-medium ${BUTTON_SECONDARY}`

/** A team's own page (every screen reviewed spec §3): its hero, Add to a project, its people and agents, and the projects it works in. */
export function TeamPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const base = teamsBase(pathname)
  const teamQuery = useQuery(getTeam, { id: id! })
  const { data: team, refetch } = teamQuery
  const read = useBackgroundRead(teamQuery, { what: 'The team' })
  const { data: me } = useQuery(getUserSettings)
  const [picker, setPicker] = useState<'avatar' | 'cover' | null>(null)
  const savePictures = useSavePictures({ kind: 'team', id: id ?? '' }, () => void refetch())
  const remove = useAction(deleteTeam)
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState('')
  const [asking, setAsking] = useState(false)
  const problemDialog = useAttentionWhen(problem, { kind: 'alert' })
  const isAdmin = me?.role === 'ADMIN'

  const crumbs = [rootCrumbFor(pathname), { label: 'Teams', href: base }, { label: team?.name ?? '…' }]
  if (!team && saysNotFound(teamQuery.error)) return <RecordNotFoundPage kind="team" trail={crumbs.slice(0, 2)} />
  if (!team) {
    return (
      <AppLayout breadcrumbs={crumbs}>
        <div className="px-6 py-16 text-center text-text-muted">{read.failedWithoutData ? read.nudge : 'Loading…'}</div>
      </AppLayout>
    )
  }

  const askDelete = async () => {
    setAsking(false)
    setProblem('')
    try { await remove({ id: team.id }); navigate(base) } catch (err) { setProblem(pressFailureWords(err, 'Could not delete the team')) }
  }

  return (
    <AppLayout breadcrumbs={crumbs}>
      <IdentityHero
        name={team.name}
        subline={team.purpose || 'A team'}
        avatarUrl={team.avatarUrl}
        coverUrl={team.coverUrl}
        onOpenPicker={isAdmin ? setPicker : undefined}
        actions={isAdmin ? (
          <>
            <button type="button" className={BUTTON} onClick={() => setAdding(true)}>Add to a project</button>
            <MoreMenu items={[
              { label: 'Edit name and purpose', onSelect: () => setEditing(true) },
              { label: 'Delete team', danger: true, separatorBefore: true, onSelect: () => setAsking(true) },
            ]} />
          </>
        ) : undefined}
      />
      {problemDialog}
      <PicturePicker
        open={picker !== null} initialTab={picker ?? 'avatar'} onClose={() => setPicker(null)} save={savePictures}
        subject={{ kind: 'team', name: team.name, role: 'Team' }}
        saved={{ avatarUrl: team.avatarUrl, avatarRecipe: team.avatarRecipe, coverUrl: team.coverUrl, coverRecipe: team.coverRecipe }}
      />
      {read.nudge}
      <ConfirmDialog
        open={asking}
        title={`Delete the team ${team.name}?`}
        description="Its members stay in the organisation, and the projects it works in stay as they are. The team itself cannot be brought back."
        confirmLabel={`Delete ${team.name}`}
        destructive
        onConfirm={() => void askDelete()}
        onCancel={() => setAsking(false)}
      />
      <div className="max-w-4xl px-4 pb-12 pt-6 lg:px-10">
        <TeamMembers team={team} isAdmin={isAdmin} onChanged={() => void refetch()} />
        <TeamWorksIn team={team} />
      </div>
      <TeamDialog open={editing} team={team} onClose={() => setEditing(false)} onSaved={() => void refetch()} />
      <AddToProjectDialog open={adding} team={team} onClose={() => setAdding(false)} onAdded={() => void refetch()} />
    </AppLayout>
  )
}
