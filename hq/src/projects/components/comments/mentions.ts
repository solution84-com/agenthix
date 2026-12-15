/**
 * Naming someone in a comment with @ (tasks.md T14): what is being typed, whom the words name once written, and how a
 * name reads. The words keep a name as it was typed; the ids sent with them say who is meant.
 */
export interface Named { userId: string; name: string }

export interface Typing {
  /** Where the @ is. */
  at: number
  typed: string
}

const LONGEST = 60

/** The @ the caret is in, if any: not one inside a word, such as an email address. A name may be of several words. */
export function typingMention(text: string, caret: number): Typing | null {
  const before = text.slice(0, caret), at = before.lastIndexOf('@')
  if (at < 0 || (at > 0 && !/[\s(]/.test(before[at - 1]))) return null
  const typed = before.slice(at + 1)
  return typed.length <= LONGEST && !typed.includes('\n') ? { at, typed } : null
}

/** Those whose name, or a word of it, starts with what is typed. */
export function peopleMatching<P extends { name: string }>(people: readonly P[], typed: string): P[] {
  const q = typed.toLowerCase()
  return people.filter(({ name }) => { const n = name.toLowerCase(); return n.startsWith(q) || n.includes(` ${q}`) })
}

/** Puts a name where the @ was typed; answers the text and where the caret goes. */
export function putMention(text: string, caret: number, { at }: Typing, name: string): { text: string; caret: number } {
  const before = `${text.slice(0, at)}@${name} `
  return { text: before + text.slice(caret).replace(/^ /, ''), caret: before.length }
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The text in pieces, each of these names after an @ apart; a longer name before one it starts with. */
export function splitMentions(text: string, names: readonly string[]): { words: string; name: string | null }[] {
  if (names.length === 0) return [{ words: text, name: null }]
  const any = [...new Set(names)].sort((a, b) => b.length - a.length).map(escaped).join('|')
  return text.split(new RegExp(`(?<![\\p{L}\\p{N}])@(${any})(?![\\p{L}\\p{N}])`, 'u'))
    .map((words, i) => (i % 2 === 1 ? { words: `@${words}`, name: words } : { words, name: null })).filter(p => p.words !== '')
}

/** Whom the words name. Of two people of one name, the one who was `picked`; with neither picked, nobody is guessed at. */
export function mentionedIn(text: string, people: readonly Named[], picked: readonly string[] = []): string[] {
  const said = new Set(splitMentions(text, people.map(p => p.name)).flatMap(p => p.name ?? []))
  return [...said].flatMap((name) => {
    const called = [...new Set(people.filter(p => p.name === name).map(p => p.userId))]
    return called.length === 1 ? called : called.filter(id => picked.includes(id))
  })
}

type MdNode = { type: string; value?: string; children?: MdNode[]; data?: { hName: string; hProperties: { className: string } } }
// Ink on a neutral chip: the accent is for what opens something, and a name opens nothing.
const MARK = { hName: 'span', hProperties: { className: 'rounded bg-chip px-1 font-medium text-text-primary' } }

/** For the Markdown renderer: each of these names after an @, marked. Not in a link or in code. */
export const remarkMentions = (names: readonly string[]) => () => (tree: MdNode) => {
  const walk = (node: MdNode) => {
    node.children = node.children?.flatMap((c): MdNode[] => {
      if (c.type === 'text') return splitMentions(c.value ?? '', names).map(({ words, name }) => (name ? { type: 'emphasis', data: MARK, children: [{ type: 'text', value: words }] } : { type: 'text', value: words }))
      if (c.type !== 'link') walk(c)
      return [c]
    })
  }
  walk(tree)
}
