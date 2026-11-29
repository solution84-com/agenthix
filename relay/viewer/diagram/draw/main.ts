/**
 * The drawing frame (`src/viewer/diagramPolicy.ts`): Mermaid draws the text the viewer hands it, here alone, in a frame
 * with an origin of its own. It says it is waiting (until the viewer answers), then that it drew or failed. A link in
 * what it drew is never followed. While the viewer says ＋ Add is picking, a press proposes the box or arrow under it
 * (`names.ts`) and does nothing else.
 */
import './guard'
import '@mermaid-js/tiny/dist/mermaid.tiny.js'
import {
  ARTEFACT_PAGE_PICKING_MESSAGE, DIAGRAM_PREVIEW_LIMIT, diagramPickMessage, withoutResourceHints,
} from '@agenthix/core/diagram-viewer'
import { DRAW_STATE, readDrawSource, type DrawState } from '../frameMessages'
import { siteConfig } from './config'
import { nameAt } from './names'

const defaults = mermaid.mermaidAPI.getConfig()
// Before the page has loaded: Mermaid would otherwise look for diagrams in the page on its own.
mermaid.initialize(siteConfig('light', defaults))

const tell = (message: unknown) => window.parent.postMessage(message, '*')
const say = (state: DrawState['state'], reason?: DrawState['reason']) => tell({ type: DRAW_STATE, state, ...(reason && { reason }) })

let source: string | null = null
let picking = false
let drawn: Element | null = null

// The viewer's script may not be listening yet: say so until it answers, for a while.
let asks = 0
const asking = window.setInterval(() => {
  if (source !== null || ++asks > 100) window.clearInterval(asking)
  else say('waiting')
}, 100)
say('waiting')

async function draw(text: string, theme: 'light' | 'dark'): Promise<void> {
  if (text.length > DIAGRAM_PREVIEW_LIMIT) {
    say('failed', 'too-large')
    return
  }
  document.documentElement.dataset.theme = theme
  mermaid.initialize(siteConfig(theme, defaults))
  try {
    const { svg } = await mermaid.render('diagram', text)
    const box = document.createElement('main')
    box.className = 'diagram'
    box.innerHTML = withoutResourceHints(svg)
    document.body.replaceChildren(box)
    drawn = box.querySelector('svg')
    say('drawn')
  } catch {
    document.body.replaceChildren()
    say('failed', 'unreadable')
  }
}

window.addEventListener('message', event => {
  if (event.source !== window.parent) return
  const data = event.data as { type?: unknown; picking?: unknown } | null
  if (data?.type === ARTEFACT_PAGE_PICKING_MESSAGE && typeof data?.picking === 'boolean') {
    picking = data?.picking === true
    document.documentElement.classList.toggle('picking', picking)
    return
  }
  const handed = readDrawSource(event.data)
  if (handed && source === null) {
    source = handed.text
    void draw(handed.text, handed.theme)
  }
})

// Links are inert, and while picking a press is a pick and nothing else.
function stop(event: Event): void {
  event.preventDefault()
  event.stopImmediatePropagation()
}
for (const type of ['click', 'auxclick', 'dblclick', 'mousedown', 'mouseup', 'pointerup']) {
  window.addEventListener(type, event => {
    if (picking || (event.target as Element | null)?.closest?.('a')) stop(event)
  }, true)
}
window.addEventListener('pointerdown', event => {
  const target = event.target as Element | null
  if (!picking) {
    if (target?.closest?.('a')) stop(event)
    return
  }
  stop(event)
  if (!target || !drawn || source === null) return
  const name = nameAt(target, drawn, source, { x: event.clientX, y: event.clientY })
  if (name) tell(diagramPickMessage(name))
}, true)
window.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.target as Element | null)?.closest?.('a')) stop(event)
}, true)
