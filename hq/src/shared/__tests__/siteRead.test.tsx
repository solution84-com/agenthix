// @vitest-environment jsdom
/** A failed read of hq's says who failed: HQ, a site, or the answer HQ gave. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ReadFailed, ReadFailedLine, useSiteRead } from '../siteRead'
import { PlaceWaits } from '../../places/placeWaits'
import { READ_FAILURES } from '../testing/readFailures'

afterEach(cleanup)

const SITE_WORDS = 'Studio Mac isn’t answering.'
const siteAway = Object.assign(new Error(SITE_WORDS), { statusCode: 503, data: { message: SITE_WORDS } })
const frontDoor = Object.assign(new Error('Request failed with status code 503 Service Unavailable: POST http://hq/x'), { statusCode: 503 })

function SiteScreen({ error }: { error: unknown }) {
  return <>{useSiteRead({ data: undefined, error, dataUpdatedAt: 0, refetch: vi.fn() }, { what: 'The files' }).nudge}</>
}

describe('a failed read says who failed @SC-1929 @SC-1937', () => {
  it.each(READ_FAILURES)('%s, in place of the content', (_, error, words, again) => {
    for (const shown of [<ReadFailed error={error} what="The files" retry={vi.fn()} />, <SiteScreen error={error} />]) {
      render(shown)
      expect(screen.getByRole('status').textContent).toBe(again ? `The files could not be read${words}Try again` : words)
      cleanup()
    }
  })

  it.each(READ_FAILURES)('%s, in a slot of one line', (_, error, words, again) => {
    render(<ReadFailedLine error={error} what="The files" retry={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toBe(again ? 'The files could not be read. Try again' : words)
  })

  it('a site that did not answer in its own words, and a front door’s 503 as HQ not answering @SC-1931', () => {
    const { rerender } = render(<SiteScreen error={siteAway} />)
    expect(screen.getByRole('status').textContent).toContain(SITE_WORDS)
    rerender(<SiteScreen error={frontDoor} />)
    expect(screen.getByRole('status').textContent).toBe('The files could not be readHQ did not answer.Try again')
  })

  it('a place that knows why its site takes nothing says that, and leaves every other failure as it is', () => {
    const waits = () => 'Storefront is locked since 14:02.'
    const within = (error: unknown) => (
      <PlaceWaits.Provider value={waits}><SiteScreen error={error} /><ReadFailed error={error} what="The files" retry={vi.fn()} /></PlaceWaits.Provider>
    )
    const { rerender } = render(within(siteAway))
    expect(screen.getAllByRole('status').map(s => s.textContent)).toEqual(Array(2).fill('The files could not be readStorefront is locked since 14:02.Try again'))
    rerender(within(frontDoor))
    for (const s of screen.getAllByRole('status')) expect(s.textContent).toContain('HQ did not answer.')
  })
})
