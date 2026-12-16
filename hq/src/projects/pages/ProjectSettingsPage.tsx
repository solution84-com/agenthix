import { useState } from 'react'
import type { ProjectRole } from '@agenthix/core'
import { useParams } from 'react-router'
import { useQuery, getProjectByKey, getProjectMembers, getUserSettings, getBillingProfileChoices } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useAuth } from 'wasp/client/auth'
import { ProjectRunTimeLimit } from '../../automation/pages/ProjectRunTimeLimit'
import { ProjectBillingSection } from '../../billing/components/ProjectBillingSection'
import { ArchiveFinishedSection } from './ArchiveFinishedSection'
import { AboutSection } from './settings/AboutSection'
import { AccessSection } from './settings/AccessSection'
import { FilesSharedLine } from './settings/FilesSharedLine'
import { AgentsSection } from './settings/AgentsSection'
import { DeleteSection } from './settings/DeleteSection'
import { ModelsLine, ModelsSection } from './settings/ModelsSection'
import { FilingSection } from './settings/FilingSection'
import { ProductsSection } from './settings/ProductsSection'
import { DatesSection } from './settings/DatesSection'
import { SpaceSection } from './settings/SpaceSection'
import { CloseSection } from '../screen/ClosingProject'
import { useProjectSpace } from '../screen/useProjectSpace'
import { Section } from './settings/Part'
import { SettingsTabs, useSettingsTab } from './settings/SettingsTabs'
import { TaskTypesActions, TaskTypesTab } from './settings/types/TaskTypesTab'
import { CustomFieldsActions, CustomFieldsTab } from './settings/fields/CustomFieldsTab'
import { adminsLine, settingsRights } from './settings/settingsRights'
import type { SettingsProject } from './settings/types'

type Member = { userId: string; username: string; role: ProjectRole }

/**
 * A project's Settings tool (every screen reviewed spec §3), in tabs (spec D10, D4): General, Task types, Custom
 * fields, and Runs and finished tasks. Each part is a field only for the people the server lets change it, and text for everyone else.
 * Each part saves on its own. Your space has the same tabs; its General holds only its description, and it has no
 * Delete. `projectKey` names the project where the address does not (Your space, at `/space`).
 */
export function ProjectSettingsPage({ projectKey }: { projectKey?: string } = {}) {
  const params = useParams<{ key: string }>()
  const key = projectKey ?? params.key
  const { data: authUser } = useAuth()
  const projectQuery = useQuery(getProjectByKey, key ? { key } : undefined)
  const { data: project } = projectQuery
  const { data: mySettings } = useQuery(getUserSettings)
  const { data: billingChoices } = useQuery(getBillingProfileChoices)
  const proj: SettingsProject | undefined = project
  const membersQuery = useQuery(getProjectMembers, proj?.id ? { projectId: proj.id } : undefined)
  const { data: members } = membersQuery
  const read = useBackgroundRead({
    data: proj && members ? true : undefined, error: projectQuery.error ?? membersQuery.error ?? null,
    dataUpdatedAt: Math.min(projectQuery.dataUpdatedAt, membersQuery.dataUpdatedAt || Infinity),
    refetch: () => { void projectQuery.refetch(); void membersQuery.refetch() },
  }, { what: 'The settings' })
  const [tab, setTab] = useSettingsTab()
  const [newField, setNewField] = useState(false)
  const { space: projectSpace, failed: spaceFailed, retry: retrySpace } = useProjectSpace(proj?.id)

  if (!proj || !members) return read.failedWithoutData ? read.nudge : <p className="px-6 py-6 text-small text-text-muted">Loading…</p>

  const people = members as Member[]
  const personal = !!proj.personalOwnerId
  const space = personal && !!proj.personalSpace
  const rights = settingsRights({
    personal,
    space,
    isProjectAdmin: people.some(m => m.userId === authUser?.id && m.role === 'ADMIN'),
    isOrgAdmin: (mySettings as { role?: string } | undefined)?.role === 'ADMIN',
    closed: !!proj.closedAt,
  })
  const isMember = people.some(m => m.userId === authUser?.id)

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="flex items-start gap-3 px-6 pt-6 max-lg:px-3 max-lg:pt-4">
        <h2 className="min-w-0 flex-1 text-h2 font-medium text-text-primary max-lg:hidden">Settings</h2>
        {tab === 'types' && <TaskTypesActions project={proj} />}
        {tab === 'fields' && <CustomFieldsActions project={proj} onNew={() => setNewField(true)} />}
      </div>
      <div className="mt-4 px-6 max-lg:mt-0 max-lg:px-3"><SettingsTabs tab={tab} onChange={setTab} /></div>
      <div role="tabpanel" id="settings-tabpanel" aria-labelledby={`settings-tab-${tab}`} className="px-6 py-6 max-lg:px-3 max-lg:py-4">
        {tab === 'types' && <TaskTypesTab project={proj} />}
        {tab === 'fields' && <CustomFieldsTab project={proj} newOpen={newField} onNewClose={() => setNewField(false)} />}
        {tab === 'runs' && (
          <div className="max-w-lg space-y-6">
            <Section title="Runs">
              <ProjectRunTimeLimit projectId={proj.id} canEdit={rights.editOwn} />
            </Section>
            <Section title="Finished tasks">
              <ArchiveFinishedSection scope={{ kind: 'project', projectId: proj.id }} canEdit={rights.editOwn} />
            </Section>
          </div>
        )}
        {tab === 'general' && (
          <div className="max-w-lg space-y-6">
            {rights.editOwn && <p className="text-small text-text-muted">Changes save as you make them.</p>}
            {rights.namesAdmins && (
              <p className="text-small text-text-secondary">{adminsLine(people.filter(m => m.role === 'ADMIN').map(m => m.username))}</p>
            )}
            {personal && (
              <p className="text-small text-text-muted">
                {space
                  ? 'Only you see your space. Agents work in it as you, in your own files, with your own model access and your own agent settings.'
                  : 'Only you see this project. Agents work in it as you, in its own files, with your own model access and your own agent settings.'}
              </p>
            )}

            <Section title="About">
              <AboutSection project={proj} canEdit={rights.editOwn} personal={personal} space={space} />
              {!space && <DatesSection project={proj} canEdit={rights.editOwn} />}
              {!personal && <FilingSection project={proj} canEdit={rights.editFiling} />}
            </Section>

            {!personal && (
              <Section title="Products">
                <ProductsSection project={proj} canEdit={rights.editOwn} />
              </Section>
            )}

            {!space && (
              <Section title="Space">
                <SpaceSection project={proj} space={projectSpace} failed={spaceFailed} onRetry={retrySpace} mayMove={rights.move} />
              </Section>
            )}

            {!personal && (
              <Section title="Access">
                <AccessSection project={proj} canEdit={rights.editOwn} spaceName={projectSpace?.name} />
                <FilesSharedLine projectName={proj.name} />
              </Section>
            )}

            {!personal && (
              <Section title="Agents">
                <AgentsSection project={proj} canEdit={rights.editOwn} />
              </Section>
            )}

            {!personal && (
              <Section title="Models">
                {rights.editOwn ? <ModelsSection projectId={proj.id} /> : <ModelsLine projectId={proj.id} />}
              </Section>
            )}

            {!personal && (billingChoices?.length ?? 0) >= 2 && (
              <Section title="Billing">
                <ProjectBillingSection projectId={proj.id} />
              </Section>
            )}

            {rights.closeOrReopen && (
              <Section title={proj.closedAt ? 'Closed' : 'Close'}>
                <CloseSection project={proj} isMember={isMember} />
              </Section>
            )}

            {rights.deleteOffer !== 'none' && (
              <Section title="Delete">
                <DeleteSection project={proj} offer={rights.deleteOffer} />
              </Section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
