// @vitest-environment jsdom
/**
 * hq's page as it arrives and as React takes it over, with Wasp's own page frame: a stored dark choice is dark from the
 * head's script on, and React finds the page it expects.
 */
import { useInsertionEffect, type ComponentType, type ReactNode } from 'react'
import { act } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showStoredTheme } from '../theme'
import { DARK_UNTIL_DRAWN, THEME_STORAGE_KEY, storedThemePlugin } from '../themeInit'

// Not a plain import: Wasp compiles this file into the package that one would read its types from.
const { Layout } = await vi.importActual<{ Layout: ComponentType<{ isFallbackPage?: boolean; children?: ReactNode }> }>('wasp/client/app/layout')

const seen: { theme: string | null; cover: boolean }[] = []
const look = () => ({ theme: document.documentElement.getAttribute('data-theme'), cover: !!document.getElementById(DARK_UNTIL_DRAWN) })
/** The app's own part in it (App.tsx), noting what a screen drawn at once would be drawn in. */
function App() {
  useInsertionEffect(showStoredTheme, [])
  return <p ref={(el) => { if (el) seen.push(look()) }}>The app</p>
}

let root: Root | null = null
const complaints: string[] = []

/** The page as sent: Wasp's frame, empty, with the scripts Vite adds to its head. */
function arrive() {
  const [script] = storedThemePlugin().transformIndexHtml()
  const sent = new DOMParser().parseFromString(renderToString(<Layout isFallbackPage />), 'text/html')
  document.head.innerHTML = `<script type="module">/* Vite's own */</script>${sent.head.innerHTML}`
  document.body.innerHTML = sent.body.innerHTML
  document.documentElement.lang = 'en'
  // A script set through innerHTML does not run by itself.
  new Function(script.children)()
}
const takeOver = () => act(async () => {
  root = hydrateRoot(document, <Layout isFallbackPage><App /></Layout>, { onRecoverableError: (e) => complaints.push(String(e)) })
})

beforeEach(() => {
  localStorage.clear()
  seen.length = 0
  complaints.length = 0
  document.documentElement.removeAttribute('data-theme')
  vi.spyOn(console, 'error').mockImplementation((...args) => { complaints.push(args.map(String).join(' ')) })
})
afterEach(async () => {
  await act(async () => root?.unmount())
  vi.restoreAllMocks()
})

describe('hq loading with a stored theme @SC-489', () => {
  it('dark: the empty page is dark at once, the app is drawn dark, and React reports no mismatch', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    arrive()
    expect(look()).toEqual({ theme: null, cover: true })
    expect(document.getElementById(DARK_UNTIL_DRAWN)!.textContent).toContain('color-scheme:dark!important')
    await takeOver()
    expect(document.body.textContent).toContain('The app')
    expect(seen[0]).toEqual({ theme: 'dark', cover: false })
    expect(complaints).toEqual([])
  })

  it('light: nothing is added to the page', async () => {
    arrive()
    expect(look()).toEqual({ theme: null, cover: false })
    await takeOver()
    expect(look()).toEqual({ theme: null, cover: false })
    expect(complaints).toEqual([])
  })

  it('storage the browser refuses leaves the page light', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('refused') })
    expect(arrive).not.toThrow()
    expect(look()).toEqual({ theme: null, cover: false })
  })
})
