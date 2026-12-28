// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepFocus } from '../keepFocus'

const at = () => document.activeElement?.id
const el = (id: string) => document.getElementById(id) as HTMLButtonElement
beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = '<main><h1 id="page">Home</h1><section><h2 id="part">Issues</h2><button id="dismiss">Dismiss</button></section><button id="other">Other</button></main>'
  el('dismiss').focus()
})
afterEach(() => { vi.advanceTimersByTime(60_000); vi.useRealTimers() })

it('goes to the heading of the part when the button goes, and to the page when the part does', () => {
  keepFocus()
  el('dismiss').remove(); vi.advanceTimersByTime(100)
  expect(at()).toBe('part')
  document.querySelector('section')!.remove(); vi.advanceTimersByTime(100)
  expect(at()).toBe('page')
})

it('waits for a button greyed meanwhile, and for a dialog however long it is open', () => {
  keepFocus()
  el('dismiss').blur(); el('dismiss').disabled = true; vi.advanceTimersByTime(500)
  expect(at()).toBe('')
  document.body.insertAdjacentHTML('beforeend', '<div role="dialog" id="d"></div>'); vi.advanceTimersByTime(30_000)
  el('d').remove(); el('dismiss').disabled = false; vi.advanceTimersByTime(100)
  expect(at()).toBe('dismiss')
})

it('leaves the focus where the person puts it', () => {
  keepFocus()
  el('other').focus(); vi.advanceTimersByTime(100)
  el('other').remove(); vi.advanceTimersByTime(1_000)
  expect(at()).toBe('')
})

it('after Try again in the dialog that said it failed, comes back to the button first pressed', () => {
  keepFocus()
  document.body.insertAdjacentHTML('beforeend', '<div role="dialog" id="d"><button id="try">Try again</button></div>')
  el('try').focus(); vi.advanceTimersByTime(30_000)
  keepFocus()
  el('d').remove(); vi.advanceTimersByTime(5_000)
  expect(at()).toBe('dismiss')
})

it('goes to the heading above when its own part has none', () => {
  document.querySelector('main')!.insertAdjacentHTML('beforeend', '<section id="card"><button id="on">Turn on</button></section><h2 id="after">Next</h2>')
  el('on').focus()
  keepFocus()
  el('card').remove(); vi.advanceTimersByTime(100)
  expect(at()).toBe('part')
})
