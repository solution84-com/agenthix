/** The longest run drawn as one piece: a line longer than this is cut into pieces, so no run is megabytes wide. */
export const LINE_CHUNK = 1000

/** Where a long line may be cut, nearest the end of the window first: after a comma, a closing brace or bracket, or a space. */
const BREAK = /[,}\] ]/g

/** The text as lines, any line longer than `max` cut into pieces (at a comma, bracket or space where it can be). */
export function splitLines(text: string, max = LINE_CHUNK): string[] {
  return numberedLines(text, max).map(p => p.text)
}

/** `splitLines`, each piece with the file's line it is part of (counted from 1). */
export function numberedLines(text: string, max = LINE_CHUNK): { text: string; line: number }[] {
  if (text === '') return []
  const lines = text.split('\n')
  if (text.endsWith('\n')) lines.pop()
  const out: { text: string; line: number }[] = []
  for (const [index, line] of lines.entries()) {
    let rest = line
    while (rest.length > max) {
      const window = rest.slice(0, max)
      BREAK.lastIndex = 0
      let cut = 0
      for (let m = BREAK.exec(window); m; m = BREAK.exec(window)) cut = m.index + 1
      if (cut < max / 2) cut = max
      out.push({ text: rest.slice(0, cut), line: index + 1 })
      rest = rest.slice(cut)
    }
    out.push({ text: rest, line: index + 1 })
  }
  return out
}

/** Text as text, one block per line, wrapped; never as HTML, and never one run too long for the browser to wrap. */
export function TextLines({ text }: { text: string }) {
  return (
    <pre className="whitespace-pre-wrap break-words font-mono text-small text-text-primary">
      {numberedLines(text).map((piece, i) => <span key={i} data-line={piece.line} className="block min-h-[1lh]">{piece.text}</span>)}
    </pre>
  )
}
