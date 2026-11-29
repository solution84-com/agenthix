// Builds the diagram viewer's files into a folder: the viewer page's script and style, and the drawing frame's one
// classic script (the small Mermaid build, pinned in package.json, bundled in after the drawing's guard; no CDN, no
// parts loaded later) and its style. ui's design tokens go ahead of each style. The build and the browser test use it.
import { build } from 'esbuild'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// The small build is written to be loaded on its own: it declares its holder with `var` at the top of the script and
// then reads it back from `globalThis`. Bundled, that `var` is the bundle's own, so it is read from there instead;
// the build then sets `globalThis.mermaid` as it would on its own. Nothing else of the file is changed.
const HOLDER = 'globalThis.__esbuild_esm_mermaid_nm'
const mermaidInScope = {
  name: 'mermaid-in-scope',
  setup(b) {
    b.onLoad({ filter: /@mermaid-js[\\/]tiny[\\/]dist[\\/]mermaid\.tiny\.js$/ }, args => {
      const text = readFileSync(args.path, 'utf8')
      if (text.split(HOLDER).length !== 2) throw new Error(`the small Mermaid build no longer reads ${HOLDER} once: check how it is loaded`)
      return { contents: text.replace(HOLDER, '__esbuild_esm_mermaid_nm'), loader: 'js' }
    })
  },
}

export async function buildDiagramViewer(out, { logLevel = 'info' } = {}) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const common = { bundle: true, platform: 'browser', target: 'es2022', minify: true, logLevel, legalComments: 'linked', absWorkingDir: root }
  await build({ ...common, format: 'esm', entryPoints: ['viewer/diagram/main.ts'], outfile: join(out, 'viewer.js') })
  // A classic script: the drawing's origin is opaque, and a module script from it would be a CORS request.
  await build({ ...common, format: 'iife', entryPoints: ['viewer/diagram/draw/main.ts'], outfile: join(out, 'draw.js'), plugins: [mermaidInScope] })
  const tokens = readFileSync(join(root, '../ui/src/theme/tokens.css'), 'utf8').replace(/@theme\s*\{/, ':root {')
  writeFileSync(join(out, 'viewer.css'), `${tokens}\n${readFileSync(join(root, 'viewer/diagram/viewer.css'), 'utf8')}`)
  writeFileSync(join(out, 'draw.css'), `${tokens}\n${readFileSync(join(root, 'viewer/diagram/draw/draw.css'), 'utf8')}`)
  writeFileSync(join(out, 'LICENSE_MERMAID'), readFileSync(join(root, 'node_modules/@mermaid-js/tiny/LICENSE')))
  return out
}
