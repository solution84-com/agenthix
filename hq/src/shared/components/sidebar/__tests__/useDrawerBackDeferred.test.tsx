// @vitest-environment jsdom
/**
 * The app's router draws a move when React has time for it, so on a slow phone a back can be made before the entry the
 * drawer added was ever drawn. That back still does what it does on a fast one (places.md L17b).
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'
import { createBrowserRouter, useLocation, useNavigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, describe, expect, it } from 'vitest'
import { useDrawerBack } from '../useDrawerBack'

let drawer: { set: (at: 'closed' | 'places' | 'layer') => void; home: () => void }
let router: ReturnType<typeof createBrowserRouter>

function Page() {
  const [at, setAt] = useState<'closed' | 'places' | 'layer'>('closed')
  const navigate = useNavigate()
  drawer = { set: setAt, home: () => { void navigate('/', { replace: true }); setAt('closed') } }
  useDrawerBack(at !== 'closed', at === 'layer', useCallback(() => setAt((was) => (was === 'layer' ? 'places' : 'closed')), []))
  return <output data-testid="seen">{`${at} ${useLocation().pathname}`}</output>
}

const seen = () => screen.getByTestId('seen').textContent
const marked = () => window.history.state?.usr?.phoneDrawer === true
const systemBack = async () => {
  const gone = new Promise((r) => window.addEventListener('popstate', r, { once: true }))
  window.history.back()
  await gone
}

/** The page before is Tasks. `act` holds back what the router draws until it ends; only `flushSync` is drawn at once. */
const show = async () => {
  window.history.pushState(null, '', '/tasks')
  window.history.pushState(null, '', '/')
  router = createBrowserRouter([{ path: '*', element: <Page /> }])
  await act(async () => { render(<RouterProvider router={router} />) })
}
afterEach(() => { cleanup(); router.dispose() })

describe('a back made before the drawer\'s own entry is drawn @SC-2374', () => {
  it('leaves the page, once the drawer is closed', async () => {
    await show()
    await act(async () => {
      flushSync(() => drawer.set('places'))
      await waitFor(() => expect(marked()).toBe(true))
      flushSync(() => drawer.set('closed'))
      await systemBack()
    })
    await waitFor(() => expect(seen()).toBe('closed /tasks'))
  })

  it('leaves the page, once the drawer is closed by choosing the page already open', async () => {
    await show()
    await act(async () => {
      flushSync(() => drawer.set('places'))
      await waitFor(() => expect(marked()).toBe(true))
      flushSync(() => drawer.home())
    })
    await waitFor(() => expect(marked()).toBe(true))
    await act(systemBack)
    await waitFor(() => expect(seen()).toBe('closed /tasks'))
  })

  it('goes back one layer while the drawer is open, and the next closes it', async () => {
    await show()
    await act(async () => {
      flushSync(() => drawer.set('layer'))
      await waitFor(() => expect(marked()).toBe(true))
      await systemBack()
    })
    await waitFor(() => expect([seen(), marked()]).toEqual(['places /', true]))
    await act(systemBack)
    await waitFor(() => expect(seen()).toBe('closed /'))
    await act(systemBack)
    await waitFor(() => expect(seen()).toBe('closed /tasks'))
  })
})
