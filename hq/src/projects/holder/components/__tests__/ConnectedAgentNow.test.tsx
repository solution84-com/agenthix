// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
const me = vi.hoisted(() => ({ id: 'avery' }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: me }) }))

import type { AgentReport } from '@agenthix/core'
import { ConnectedAgentNow } from '../ConnectedAgentNow'

const show = (report?: Partial<AgentReport> & Pick<AgentReport, 'state'>, minutesAgo = 1) => render(
  <ConnectedAgentNow agent={{ userId: 'avery', name: 'Avery', via: 'Claude Code', ...(report ? { report: { where: 'A laptop', link: 'https://claude.ai/code/x', at: new Date(Date.now() - minutesAgo * 60_000).toISOString(), ...report } } : {}) }} />)
afterEach(() => { cleanup(); me.id = 'avery' })

it('says it runs, where, and opens its session @SC-2663', () => {
  show({ state: 'RUNNING' })
  expect(screen.getByText('Claude Code, for Avery · running')).toBeTruthy()
  expect(screen.getByText(/^Where: A laptop · Last reported at /)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Open its session' }).getAttribute('href')).toBe('https://claude.ai/code/x')
})
it('does not say it still runs after ten minutes of silence @SC-2663', () => {
  show({ state: 'RUNNING' }, 11)
  expect(screen.getByText(/last heard from/)).toBeTruthy()
  expect(screen.getByText('It said it was running. Agenthix can’t tell whether it still is.')).toBeTruthy()
})
it('names who it needs, to them and to others @SC-2663', () => {
  show({ state: 'NEEDS_YOU' }, 600)
  expect(screen.getByText('Claude Code, for Avery, needs you')).toBeTruthy()
  cleanup()
  me.id = 'blake'
  show({ state: 'NEEDS_YOU' })
  expect(screen.getByText('Claude Code, for Avery, needs Avery')).toBeTruthy()
})
it('has no session to open once it stopped, and takes no room when it said nothing @SC-2663', () => {
  show({ state: 'STOPPED' })
  expect(screen.getByText(/stopped/)).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  cleanup()
  expect(show().container.innerHTML).toBe('')
})
