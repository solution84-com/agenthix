/** The first line of a text that says something: Markdown marks and blank lines left out. */
export function firstLine(text: string | null): string | null {
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.replace(/^[\s>#*_`-]+/, '').replace(/[*_`]+$/, '').trim()
    if (line) return line
  }
  return null
}
