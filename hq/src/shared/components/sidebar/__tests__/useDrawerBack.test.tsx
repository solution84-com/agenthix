// @vitest-environment jsdom
/**
 * The system back gesture goes back one layer of the phone's drawer (places.md L17b), and once it is closed the page
 * before is one back away, however it was closed.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useCallback, useState } from 'react'
import { BrowserRouter, useLocation, useNavigate } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useDrawerBack } from '../useDrawerBack'

/** A drawer with two layers, as `PhoneDrawer` keeps them, and the address. */
function Harness() {
  const [open, setOpen] = useState(false)
  const [layer, setLayer] = useState(false)
  const back = useCallback(() => { if (layer) setLayer(false); else setOpen(false) }, [layer])
  useDrawerBack(open, layer, back)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  return (
    <>
      <output data-testid="where">{pathname}</output>
      <output data-testid="drawer">{open ? (layer ? 'layer' : 'places') : 'closed'}</output>
      <button type="button" onClick={() => setOpen(true)}>Open menu</button>
      <button type="button" onClick={() => setLayer(true)}>Projects</button>
      <button type="button" onClick={() => setOpen(false)}>Close</button>
      <button type="button" onClick={() => { navigate('/', { replace: true }); setOpen(false) }}>Home</button>
      <button type="button" onClick={() => { navigate('/projects'); setOpen(false) }}>All projects</button>
      {/* What the system back gesture does: the history goes back one entry. */}
      <button type="button" onClick={() => navigate(-1)}>System back</button>
    </>
  )
}

/** In the tab's own history (jsdom's), as the app's router keeps it: the page before is Tasks. */
const show = () => {
  window.history.pushState(null, '', '/tasks')
  window.history.pushState(null, '', '/')
  return render(<BrowserRouter><Harness /></BrowserRouter>)
}
const press = (name: string) => act(() => { fireEvent.click(screen.getByRole('button', { name })) })
const where = () => screen.getByTestId('where').textContent
const drawer = () => screen.getByTestId('drawer').textContent
/** The system back is answered a moment later, as in a browser. */
const settles = (expected: [string, string] | string) =>
  waitFor(() => expect(typeof expected === 'string' ? where() : [drawer(), where()]).toEqual(expected))

describe('the system back gesture in the phone drawer @SC-2374', () => {
  it('goes back one layer, then closes the drawer, on the same page; the next back leaves the page', async () => {
    show()
    press('Open menu')
    press('Projects')
    press('System back')
    await settles(['places', '/'])
    press('System back')
    await settles(['closed', '/'])
    // Nothing more happens on the same page: the drawer's entry is gone, so the next back leaves it.
    await new Promise((r) => setTimeout(r, 50))
    expect([drawer(), where()]).toEqual(['closed', '/'])
    press('System back')
    await settles('/tasks')
  })

  it('closed by its close button, the page before is one back away', async () => {
    show()
    press('Open menu')
    press('Projects')
    press('Close')
    expect([drawer(), where()]).toEqual(['closed', '/'])
    press('System back')
    await settles('/tasks')
  })

  it('closed by choosing the page already open, the page before is one back away', async () => {
    show()
    press('Open menu')
    press('Home')
    await waitFor(() => expect(window.history.state?.usr?.phoneDrawer).toBe(true))
    expect([drawer(), where()]).toEqual(['closed', '/'])
    press('System back')
    await settles('/tasks')
  })

  it('closed by choosing a link, back from the new page returns to the page the drawer was opened on, once', async () => {
    show()
    press('Open menu')
    press('All projects')
    await settles(['closed', '/projects'])
    press('System back')
    await settles('/')
    // Stepped over the drawer's entry, it is on the page itself: the next back leaves it.
    await waitFor(() => expect(window.history.state?.usr?.phoneDrawer).toBeUndefined())
    press('System back')
    await settles('/tasks')
  })
})
