import { PlaceSections } from '../sidebar/PlacePanel'
import { PanelBody, PanelChrome, PanelHeader } from './PanelChrome'
import { PlaceNameLink } from './panelParts'
import { useSlotPanel } from './SlotContext'

/**
 * An agent's menu in the slot (P1): Agents has no panel of its own, so it is shown only on the agent's page, from the
 * place the page hands the shell. Its name opens its page; the agent is pinned from its page, right of its title.
 */
export function AgentPanel() {
  const { pageNav } = useSlotPanel()
  if (pageNav?.kind !== 'agent') return null
  return (
    <PanelChrome label={`${pageNav.name} menu`}>
      <PanelHeader name={<PlaceNameLink nav={pageNav} />} />
      <PanelBody><PlaceSections nav={pageNav} /></PanelBody>
    </PanelChrome>
  )
}
