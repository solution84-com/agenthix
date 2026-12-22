// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { STAGE_WORDS, type FeaturesAnswer, type FeatureRow } from '../../../shared/features'

const mocks = vi.hoisted(() => ({ answer: undefined as unknown, read: {} as Record<string, unknown>, save: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getFeatures: 'getFeatures', setFeature: 'setFeature',
  useQuery: () => ({ data: mocks.answer, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn(), ...mocks.read }),
  useAction: () => mocks.save,
}))
vi.mock('../../../org/pages/OrgAdminPage', () => ({
  OrgAdminPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  OrgAdminHeading: ({ title, children }: { title: string; children?: React.ReactNode }) => <header><h1>{title}</h1>{children}</header>,
}))

import { FeaturesPage, changedLine, featureGroups } from '../FeaturesPage'

const row = (over: Partial<FeatureRow>): FeatureRow => ({
  flag: 'marketplace', stage: 'preview', on: false, onByDefault: false, switchable: false, shownInProduction: false,
  setByDevFeatures: false, changed: null, ...over,
})
const answer = (development: boolean, flags: FeatureRow[]): FeaturesAnswer => ({ development, isAdmin: true, flags })

beforeEach(() => { mocks.read = {}; mocks.save.mockReset().mockResolvedValue(undefined) })
afterEach(cleanup)

describe('Organisation › Settings › Features', () => {
  it('in production lists only features in preview, and explains only Preview @SC-1765', () => {
    mocks.answer = answer(false, [
      row({ flag: 'marketplace', stage: 'preview', shownInProduction: true, switchable: true }),
      row({ flag: 'usageBilling', stage: 'development' }),
    ])
    render(<FeaturesPage />)
    expect(screen.getByTestId('feature-marketplace')).toBeTruthy()
    expect(screen.queryByTestId('feature-usageBilling')).toBeNull()
    const explained = screen.getByLabelText('What the stages mean').textContent
    expect(explained).toContain('Preview')
    expect(explained).not.toContain('In development')
    expect(explained).not.toMatch(/\bbeta\b|\bGA\b/i)
  })

  it('says there is nothing to try when production lists none @SC-1765', () => {
    mocks.answer = answer(false, [row({ stage: 'development' })])
    render(<FeaturesPage />)
    expect(screen.getByText(/There is nothing to try right now/)).toBeTruthy()
  })

  it('in a development build lists every flag by stage, explains both, and switches any @SC-1766', async () => {
    mocks.answer = answer(true, [
      row({ flag: 'marketplace', stage: 'preview', on: true, onByDefault: true, switchable: true }),
      row({ flag: 'usageBilling', stage: 'development', on: false, onByDefault: false, switchable: true }),
    ])
    render(<FeaturesPage />)
    expect(screen.getByRole('region', { name: 'Preview' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'In development' })).toBeTruthy()
    const explained = screen.getByLabelText('What the stages mean').textContent
    expect(explained).toContain('In development')
    expect(explained).toContain('Preview')
    fireEvent.click(screen.getByRole('switch', { name: 'Marketplace is on' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ flag: 'marketplace', on: false }))
  })

  it('offers no switch for a flag this build cannot switch @SC-1766', () => {
    mocks.answer = answer(true, [row({ stage: 'preview', on: true, switchable: false })])
    render(<FeaturesPage />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows a flag DEV_FEATURES switched on as on, set by DEV_FEATURES, with its switch disabled @SC-1766', () => {
    mocks.answer = answer(true, [
      row({ flag: 'usageBilling', stage: 'development', on: true, switchable: true, setByDevFeatures: true,
        changed: { by: 'Sam', at: '2026-12-16T10:00:00Z' } }),
    ])
    render(<FeaturesPage />)
    const feature = screen.getByTestId('feature-usageBilling')
    expect(feature.textContent).toContain('Set by DEV_FEATURES')
    expect(feature.textContent).not.toContain('Switched')
    const toggle = screen.getByRole('switch', { name: 'Usage billing is on' }) as HTMLButtonElement
    expect(toggle.disabled).toBe(true)
  })

  it('shows a refusal as it came @SC-1767', async () => {
    mocks.answer = answer(false, [row({ stage: 'preview', shownInProduction: true, switchable: true })])
    mocks.save.mockRejectedValue(new Error('Only an organisation admin can switch a feature. Ask one of them. Nothing was changed.'))
    render(<FeaturesPage />)
    fireEvent.click(screen.getByRole('switch'))
    expect((await screen.findByRole('alert')).textContent).toContain('Nothing was changed.')
  })
})

describe('the features when a later read fails @SC-1930', () => {
  it('stay, and say how old they are', () => {
    mocks.answer = answer(false, [row({ stage: 'preview', shownInProduction: true, switchable: true })])
    mocks.read = { error: new TypeError('Failed to fetch'), dataUpdatedAt: Date.now() - 300_000 }
    render(<FeaturesPage />)
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
    expect(screen.getByRole('switch')).toBeTruthy()
  })
})

describe('the words beside each feature', () => {
  it('labels the two stages plainly: In development may break, Preview is stable enough to try early @SC-1766', () => {
    expect(STAGE_WORDS.development.label).toBe('In development')
    expect(STAGE_WORDS.development.line).toMatch(/being built/i)
    expect(STAGE_WORDS.development.line).toMatch(/not available outside a development build/i)
    expect(STAGE_WORDS.development.line).toMatch(/may break/)
    expect(STAGE_WORDS.preview.label).toBe('Preview')
    expect(STAGE_WORDS.preview.line).toMatch(/stable enough to try early/i)
    for (const { label, line } of Object.values(STAGE_WORDS)) expect(`${label} ${line}`).not.toMatch(/\bbeta\b|\bGA\b|experimental/i)
  })

  it('names who switched it, or its default @SC-1765', () => {
    expect(changedLine(row({ on: true, changed: { by: 'Sam', at: '2026-11-03T10:00:00Z' } }))).toMatch(/^Switched on by Sam on /)
    expect(changedLine(row({ on: false, changed: { by: null, at: '2026-11-03T10:00:00Z' } }))).toMatch(/by someone no longer here/)
    expect(changedLine(row({ onByDefault: true }))).toBe('On by default')
    expect(changedLine(row({ on: true, setByDevFeatures: true, changed: { by: 'Sam', at: '2026-11-03T10:00:00Z' } }))).toBe('Set by DEV_FEATURES')
  })

  it('groups in stage order @SC-1766', () => {
    const groups = featureGroups(answer(true, [row({ flag: 'usageBilling', stage: 'preview' }), row({ stage: 'development' })]))
    expect(groups.map(g => g.stage)).toEqual(['development', 'preview'])
  })
})
