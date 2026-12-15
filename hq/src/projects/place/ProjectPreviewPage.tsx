import { ProjectOverviewView, type ProjectPreviewData } from '@agenthix/ui/people'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { personAvatarOf } from '../../people/AuthedPersonAvatar'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import { AgentProfileTrigger } from '../../agents/profile/AgentProfileCard'
import { avatarOf } from '../agents/avatarOf'
import { useProjectSpace } from '../screen/useProjectSpace'
import { spaceHref, spaceName } from '../../shared/components/sidebar/spaceNav'
import { ClosedBanner } from '../screen/ClosingProject'
import { useRecordProjectOpen } from './recordPlaceOpen'

/** An open project the person is not in: the project's page with counts in place of its work. Join project is refused, saying who adds them (adr-0232). */
export function ProjectPreviewPage({ preview }: { preview: ProjectPreviewData }) {
  const { project } = preview
  // An open project looked at is opened, as one joined is: it shows in Recent.
  useRecordProjectOpen(project)
  // N18: its space, from the one read that names the spaces of projects the viewer may see; Projects until then.
  const { space } = useProjectSpace(project.id)
  const head = space ? { label: spaceName(space), href: spaceHref(space) } : { label: 'Projects', href: '/projects' }

  return (
    <AppLayout breadcrumbs={[head, { label: project.name }]}>
      {/* SC-2316: every screen of a closed project says so; to someone not in it, when but not who. */}
      <ClosedBanner project={project} closedAt={project.closedAt} isMember={false} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ProjectOverviewView
          preview={preview}
          now={new Date()}
          renderPersonAvatar={personAvatarOf}
          renderAgentAvatar={avatarOf}
          profileOf={(userId, children) => <PersonProfileTrigger userId={userId}>{children}</PersonProfileTrigger>}
          agentProfileOf={(agentId, children) => <AgentProfileTrigger agentId={agentId}>{children}</AgentProfileTrigger>}
          joining={false}
          onJoin={() => undefined}
        />
      </div>
    </AppLayout>
  )
}
