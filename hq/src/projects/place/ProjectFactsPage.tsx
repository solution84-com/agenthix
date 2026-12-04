import { AppLayout } from '../../shared/layouts/AppLayout'
import { Button } from '@agenthix/ui/primitives'
import { ProjectFactLines, TAKE_OVER_LABEL, useTakeOver, type ProjectFact } from '../screen/TakeOver'
import { spaceHref } from '../../shared/components/sidebar/spaceNav'

/**
 * A project an org admin is not in, opened (spaces spec S9b, screens N21a): its facts and Take over administration,
 * nothing else. Its work waits until they take it over.
 */
export function ProjectFactsPage({ fact }: { fact: ProjectFact }) {
  const { ask, dialogs } = useTakeOver()
  return (
    <AppLayout
      // N18: its space, from the facts' own space (always a team space), never from a list the viewer can't see.
      breadcrumbs={[{ label: fact.space.name, href: spaceHref({ kind: 'TEAM', key: fact.space.key }) }, { label: fact.name }]}
      title={fact.name}
      subtitle="You are not in this project. You see that it exists; its work opens once you take it over, and its members are told."
    >
      {/* Lined up with the title above it: the page's own padding, nothing centred. */}
      <div data-testid="fact-page-body" className="space-y-4 px-4 py-6 lg:px-8">
        <ProjectFactLines fact={fact} labelled />
        <div><Button variant="secondary" onClick={() => ask(fact)}>{TAKE_OVER_LABEL}</Button></div>
      </div>
      {dialogs}
    </AppLayout>
  )
}
