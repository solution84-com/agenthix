/**
 * Reading an element from a page's source for an agent's move (the unit's comments spec, *the agent's side*, section 3,
 * check 4): the page is read as text, built into elements the way a browser builds them, and never run; the
 * element is found by a selector the browser's `querySelector` reads the same way, and must be the only match.
 */
import { describe, expect, it } from 'vitest'
import { PAGE_ELEMENT_MAX_BYTES, quotePart, readPageElement, readPageSelector } from '../../index.js'

const page = `<!doctype html>
<html lang="en">
<head><title>Launch</title><style>h1 { color: x } </h1></style>
<script>document.write('<h1>not me</h1>')</script></head>
<body>
  <main>
    <h1 class="hero title" id="top">Storefront 2.0 launches <span class="accent">1&nbsp;December</span></h1>
    <p>First paragraph
    <p>Second &amp; last<br>line
    <ul><li>one<li>two</ul>
    <!-- <h2>a comment</h2> -->
    <table><tr><td>cell</td></tr></table>
    <template><h2>inert</h2></template>
    <svg viewBox="0 0 1 1"><path d="M0 0"/><text>Icon</text></svg>
  </main>
</body>
</html>`

describe("a page's element, read from its source @SC-2255", () => {
  it('finds the element by the selector the pick script makes, with its text and line', () => {
    expect(readPageElement('html > body:nth-of-type(1) > main:nth-of-type(1) > h1:nth-of-type(1)', page))
      .toEqual({ ok: true, text: 'Storefront 2.0 launches 1 December', line: 7 })
  })

  it('reads the selectors an agent writes: a tag, an id, classes, an attribute, children and descendants', () => {
    for (const s of ['h1', '#top', 'h1.hero.title', 'main > h1', 'body h1', '[id="top"]', '[lang] h1', 'main > *:first-child'])
      expect(readPageElement(s, page)).toMatchObject({ ok: true, text: 'Storefront 2.0 launches 1 December' })
    expect(readPageElement('.accent', page)).toMatchObject({ ok: true, text: '1 December' })
  })

  it('builds the elements as a browser does: closed paragraphs and list items, a table body, a br as a break', () => {
    expect(readPageElement('main > p:nth-of-type(1)', page)).toMatchObject({ ok: true, text: 'First paragraph' })
    expect(readPageElement('main > p:nth-of-type(2)', page)).toMatchObject({ ok: true, text: 'Second & last line' })
    expect(readPageElement('ul > li:nth-of-type(2)', page)).toMatchObject({ ok: true, text: 'two' })
    expect(readPageElement('table > tbody > tr > td', page)).toMatchObject({ ok: true, text: 'cell' })
    expect(readPageElement('svg > text', page)).toMatchObject({ ok: true, text: 'Icon' })
    expect(readPageElement('html > body:nth-of-type(1)', '<p>no html, head or body</p>')).toMatchObject({ ok: true, text: 'no html, head or body' })
  })

  it('never takes markup inside a script, a style, a comment or a template as elements', () => {
    expect(readPageElement('h2', page)).toEqual({ ok: false, reason: 'none' })
    expect(readPageElement('h1', page)).toMatchObject({ ok: true })
    expect(readPageElement('title', page)).toEqual({ ok: false, reason: 'outside' })
  })

  it('refuses a selector that matches more than one element, or none', () => {
    expect(readPageElement('li', page)).toEqual({ ok: false, reason: 'many' })
    expect(readPageElement('#nothing', page)).toEqual({ ok: false, reason: 'none' })
  })

  it('refuses a selector it cannot read the way a browser does, rather than guess', () => {
    for (const s of ['h1, h2', 'h1 + p', 'p ~ p', 'li:not(.x)', 'li:nth-child(2n+1)', 'h1::before', 'a[href^="x"]', '', '>', 'h1 >', 'h\\31'])
      expect(readPageSelector(s), s).toBeNull()
    expect(readPageElement('h1 + p', page)).toEqual({ ok: false, reason: 'selector' })
  })

  it('is bounded: a page past its size, too deep, or a selector that would search too long is refused', () => {
    expect(readPageElement('p', `<p>${'x'.repeat(PAGE_ELEMENT_MAX_BYTES)}</p>`)).toEqual({ ok: false, reason: 'too-large' })
    expect(readPageElement('b', `${'<div>'.repeat(5000)}<b>deep</b>`)).toEqual({ ok: false, reason: 'too-large' })
    const wide = `<body>${'<div>'.repeat(400)}${'<i></i>'.repeat(20000)}</body>`
    const started = Date.now()
    expect(readPageElement('section div div div div div div div div div div i', wide)).toEqual({ ok: false, reason: 'too-large' })
    expect(Date.now() - started).toBeLessThan(5000)
  })

  it('is what quotePart reads for an element, with no text taken from the agent', () => {
    expect(quotePart({ kind: 'element', element: '#top' }, page))
      .toEqual({ ok: true, part: { kind: 'element', element: '#top', text: 'Storefront 2.0 launches 1 December', line: 7 } })
    expect(quotePart({ kind: 'element', element: 'li' }, page)).toEqual({ ok: false, refusal: 'not-a-part' })
  })
})
