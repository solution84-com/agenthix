// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

import type { AgentReportState } from '@agenthix/core'
import { useAskFirst } from '../useAskFirst'

const go = vi.fn()
function Page({ state, to }: { state: AgentReportState; to: string | null }) {
  const { askFirst, dialog } = useAskFirst()
  const connectedAgent = { userId: 'avery', name: 'Avery', via: 'Claude Code', report: { state, at: new Date().toISOString(), where: null, link: null } }
  return <><button onClick={() => askFirst([{ connectedAgent }], to, go)}>Choose</button>{dialog}</>
}
const choose = (state: AgentReportState, to: string | null) => { render(<Page state={state} to={to} />); fireEvent.click(screen.getByText('Choose')) }
afterEach(() => { cleanup(); go.mockReset() })

it('asks before a task whose connected agent last said it runs is given to another @SC-2662', () => {
  choose('RUNNING', 'Writer')
  expect(go).not.toHaveBeenCalled()
  expect(screen.getByText(/Claude Code, for Avery, last said it was running/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Give to Writer' }))
  expect(go).toHaveBeenCalledTimes(1)
})
it.each([['STOPPED', 'Writer'], ['NEEDS_YOU', 'Writer'], ['RUNNING', null]] as const)('asks nothing when it last said %s and the new agent is %s', (state, to) => {
  choose(state, to)
  expect(go).toHaveBeenCalledTimes(1)
})
