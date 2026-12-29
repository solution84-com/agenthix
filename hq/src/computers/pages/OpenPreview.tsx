import { useAction, openComputerApp } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import { postAppEntry } from '../../workspaceView/appFrame'
import type { ShownApp } from '../shown'
import { usePress } from './usePress'

/** One app that runs on a Computer: its folder, port and branch, and opening it in a new tab. */
export function OpenPreview({ app }: { app: ShownApp }) {
  const open = useAction(openComputerApp)
  const { busy, press, failure } = usePress()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="min-w-0 flex-1 text-small text-text-secondary">Preview: <span className="text-text-primary">{app.folder} · port {app.port}</span> · branch {app.branch}</p>
      <Button variant="secondary" disabled={busy} onClick={() => void press('The preview was not opened', async () => postAppEntry(await open({ appId: app.id }), '_blank'))}>Open preview</Button>
      {failure}
    </div>
  )
}
