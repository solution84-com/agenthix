import { useState } from 'react'
import { Button, FormField, Modal, NativeSelect } from '@agenthix/ui/primitives'

/** Which environment a new Computer is given, asked only when its project lets Computers use more than one. None is chosen for them: one may be Production. */
export function StartComputerDialog({ environments, onStart, onClose }: { environments: string[]; onStart: (environment: string) => void; onClose: () => void }) {
  const [environment, setEnvironment] = useState('')
  const [tried, setTried] = useState(false)
  return (
    <Modal open onClose={onClose} title="Start a Computer">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (environment) onStart(environment) }}>
        <FormField label="Environment" htmlFor="computer-environment" hint="The Computer is given its secrets and variables, and the agents that work there can read them."
          error={tried && !environment ? 'Choose an environment.' : undefined}>
          <NativeSelect id="computer-environment" value={environment} onChange={(e) => setEnvironment(e.target.value)}>
            <option value="" disabled>Choose an environment</option>
            {environments.map(e => <option key={e} value={e}>{e}</option>)}
          </NativeSelect>
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit">Start</Button>
        </div>
      </form>
    </Modal>
  )
}
