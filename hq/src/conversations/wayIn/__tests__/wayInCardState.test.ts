import { describe, expect, it } from 'vitest'
import type { WayIn, WayInFacts } from '@agenthix/core'
import { failedTitle, wayInOf, wayInView } from '../wayInCardState'

const card = (over: Partial<WayIn> = {}): WayIn => ({
  state: 'offered', agentId: 'k', agentName: 'Kernel', projectId: 'p1', projectName: 'Storefront', askerId: 'sam',
  bringIn: [], ...over,
})
const facts = (over: Partial<WayInFacts> = {}): WayInFacts => ({ mayAdd: false, mayAsk: false, mayBringIn: false, reason: null, ...over })
const labels = (w: WayIn, f: WayInFacts | null) => wayInView(w, f).buttons.map(b => b.label)

describe('the way-in card for one viewer', () => {
  it('reads the card from a NOTICE body, and nothing else as one', () => {
    expect(wayInOf({ text: 'x', wayIn: card() })?.agentName).toBe('Kernel')
    expect(wayInOf({ text: 'Kernel was added to Storefront.' })).toBeNull()
    expect(wayInOf(null)).toBeNull()
  })

  it('someone who may add agents there: Add to Storefront', () => {
    expect(labels(card(), facts({ mayAdd: true }))).toEqual(['Add to Storefront'])
  })

  it('the asker who may not add: Ask a Storefront admin', () => {
    expect(labels(card(), facts({ mayAsk: true }))).toEqual(['Ask a Storefront admin'])
  })

  it('an agent already there comes first: Bring Ledger in, then the way in', () => {
    const w = card({ bringIn: [{ agentId: 'l', name: 'Ledger' }] })
    expect(labels(w, facts({ mayAdd: true, mayBringIn: true }))).toEqual(['Bring Ledger in', 'Add to Storefront'])
    expect(labels({ ...w, broughtIn: ['l'] }, facts({ mayAdd: true, mayBringIn: true }))).toEqual(['Add to Storefront'])
  })

  it('waiting for an admin: no Ask again, the line says so', () => {
    const v = wayInView(card({ state: 'asked' }), facts({ reason: 'Waiting for a Storefront admin.' }))
    expect(v.buttons).toEqual([])
    expect(v.waiting).toBe('Waiting for a Storefront admin')
    expect(v.reason).toBeNull()
  })

  it('an admin who sees a waiting card may still add', () => {
    expect(labels(card({ state: 'asked' }), facts({ mayAdd: true }))).toEqual(['Add to Storefront'])
  })

  it('added or declined: nothing to press; hq’s lines beside the card say what happened', () => {
    for (const state of ['added', 'declined'] as const) {
      const v = wayInView(card({ state }), facts({ reason: 'x' }))
      expect(v).toEqual({ buttons: [], waiting: null, reason: null })
    }
  })

  it('someone who may neither add nor ask: the reason, no button', () => {
    const v = wayInView(card(), facts({ reason: 'Only someone who may add agents to Storefront, or the person who asked, acts on this.' }))
    expect(v.buttons).toEqual([])
    expect(v.reason).toContain('Only someone who may add agents')
  })

  it('no facts (not read, or refused): nothing offered', () => {
    expect(wayInView(card({ bringIn: [{ agentId: 'l', name: 'Ledger' }] }), null)).toEqual({ buttons: [], waiting: null, reason: null })
  })

  it('says what a failed press did not do', () => {
    const w = card()
    expect(failedTitle({ kind: 'add', label: '' }, w)).toBe('Kernel was not added to Storefront')
    expect(failedTitle({ kind: 'ask', label: '' }, w)).toBe('No Storefront admin was asked')
    expect(failedTitle({ kind: 'bring_in', agentId: 'l', name: 'Ledger', label: '' }, w)).toBe('Ledger was not brought in')
  })
})
