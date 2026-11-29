/**
 * Mermaid's settings, set by the drawing alone. A diagram's own text can change settings too (an `%%{init: …}%%`
 * directive, or `config:` in its front matter); every setting named on the `secure` list is dropped from those, at any
 * depth. The list holds Mermaid's own defaults and every setting that could loosen what is drawn or style it from
 * outside: the safety level and its sanitiser's settings, the size caps, the theme's CSS and variables, every font
 * family, HTML labels, ids and layout loaders. The diagram keeps its theme, look, direction and spacing.
 */
import { DIAGRAM_PREVIEW_LIMIT } from '@agenthix/core/diagram-viewer'

const MERMAID_DEFAULT_SECURE = ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges']
const ALSO_SECURE = [
  'dompurifyConfig', 'themeCSS', 'themeVariables', 'fontFamily', 'altFontFamily', 'htmlLabels', 'arrowMarkerAbsolute',
  'deterministicIds', 'deterministicIDSeed', 'layout', 'elk', 'legacyMathML', 'forceLegacyMathML', 'logLevel',
  'wrap', 'markdownAutoWrap',
]
const FONT_SETTING = /font(Family|Face)$/i

/** Every setting's name in Mermaid's defaults that names a font, at any depth (a sequence's `actorFontFamily`…). */
export function fontSettings(defaults: unknown, found = new Set<string>(), depth = 0): Set<string> {
  if (depth > 4 || typeof defaults !== 'object' || defaults === null) return found
  for (const [key, value] of Object.entries(defaults)) {
    if (FONT_SETTING.test(key)) found.add(key)
    fontSettings(value, found, depth + 1)
  }
  return found
}

export const MAX_EDGES = 500

export function siteConfig(theme: 'light' | 'dark', defaults: unknown): Record<string, unknown> {
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: theme === 'dark' ? 'dark' : 'default',
    maxTextSize: DIAGRAM_PREVIEW_LIMIT,
    maxEdges: MAX_EDGES,
    suppressErrorRendering: true,
    deterministicIds: true,
    logLevel: 5,
    fontFamily: 'ui-sans-serif, system-ui, sans-serif',
    secure: [...new Set([...MERMAID_DEFAULT_SECURE, ...ALSO_SECURE, ...fontSettings(defaults)])],
  }
}
