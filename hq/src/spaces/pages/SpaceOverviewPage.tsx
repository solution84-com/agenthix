import { Link, useParams } from 'react-router'
import { EmptyState, FOCUS_RING } from '@agenthix/ui/primitives'
import type { SpaceViewOf } from '../spaceView'
import { SpaceFrame } from '../components/SpaceFrame'
import { spaceHref } from '../../shared/components/sidebar/spaceNav'
import { SpaceProjects } from '../components/SpaceProjects'
import { SpaceNewProject, mayCreateProjectIn } from '../components/SpaceNewProject'
import { BEING_HERE_GIVES, adminsLine, askAdmins, namesAnd, namesOr, noProjectsWords } from '../components/spaceWords'
import { useNoAdmin } from '../components/useNoAdmin'

const LINK = `rounded font-medium text-link hover:underline ${FOCUS_RING}`

/**
 * How the viewer is in the space, in one line, from the standing hq gave them (N10–N12, S9a). An org admin who is in
 * one of its projects reads N11's line: hq gives them the org admin's standing for its Settings and facts, but they
 * are in the space through that project like anyone else.
 */
function standingLine(view: SpaceViewOf): React.ReactNode {
  const mine = view.projects.filter(p => p.isMember).map(p => p.name)
  const through = `You're in ${view.name} through ${namesAnd(mine)}.`
  switch (view.standing) {
    case 'member':
      return BEING_HERE_GIVES
    case 'throughProject':
      return through
    case 'orgAdmin':
      return mine.length > 0 ? through : `You're not in ${view.name}. As an organisation admin you see that each of its projects exists, on Projects.`
    default:
      return view.admins.length ? `Ask ${namesOr(view.admins)} to join.` : askAdmins(view.admins)
  }
}

/**
 * A space's Overview (N10, N11) and, for someone in nothing there, its landing page (N12): only what the view holds.
 * An org admin, member or not, is told when it has no admin and sent to Settings to appoint one (S8, N17).
 */
export function SpaceOverview({ view }: { view: SpaceViewOf }) {
  const landing = view.standing === 'neither'
  const hasProjects = view.sections.includes('projects')
  const noAdmin = useNoAdmin().hasNoAdmin(view)
  const admins = adminsLine(view.admins, view.peopleCount, noAdmin)
  return (
    <>
      <section aria-label="About" className="space-y-1">
        {view.description && <p className="text-body text-text-primary">{view.description}</p>}
        {admins && (
          <p className="text-small text-text-secondary">
            {admins}
            {noAdmin && view.sections.includes('settings') && <> <Link to={spaceHref(view, 'settings')} className={LINK}>Appoint one in Settings</Link></>}
          </p>
        )}
        <p className="text-small text-text-muted">{standingLine(view)}</p>
      </section>
      <section aria-labelledby="space-projects-heading" className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="space-projects-heading" className="text-body font-medium text-text-primary">
            {landing ? 'Projects whose tasks everyone in the organisation sees' : 'Projects'}
          </h2>
          {hasProjects && view.projects.length > 0 && <Link to={spaceHref(view, 'projects')} className={`text-small ${LINK}`}>All projects ›</Link>}
        </div>
        <SpaceProjects
          projects={view.projects}
          layout="list"
          empty={<EmptyState variant="inline" title={noProjectsWords({ isAdmin: mayCreateProjectIn(view), admins: view.admins, askedAbove: landing })} />}
        />
      </section>
    </>
  )
}

export function SpaceOverviewPage() {
  const { spaceKey = '' } = useParams()
  return (
    <SpaceFrame spaceKey={spaceKey} section="overview" action={view => <SpaceNewProject view={view} />}>
      {view => <SpaceOverview view={view} />}
    </SpaceFrame>
  )
}
