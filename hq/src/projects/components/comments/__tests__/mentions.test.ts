/** Naming someone in a comment (tasks.md T14): what is being typed, whom the words name, and how a name is marked. */
import { describe, expect, it } from 'vitest'
import { mentionedIn, peopleMatching, putMention, remarkMentions, splitMentions, typingMention } from '../mentions'

const people = [{ userId: 'u1', name: 'Sam' }, { userId: 'u2', name: 'Sam Okafor' }, { userId: 'u3', name: 'Mia (ops)' }, { userId: 'u4', name: 'Zoë' }, { userId: 'u5', name: 'Zoë' }]
const typed = (text: string) => typingMention(text, text.length)

describe('typing a name @SC-2451', () => {
  it('starts at an @ that begins a word, never inside an address', () => {
    expect(typed('@')).toEqual({ at: 0, typed: '' })
    expect(typed('ask (@sa')).toEqual({ at: 5, typed: 'sa' })
    expect(typed('mail sam@ex')).toBeNull()
    expect(typed('no name here')).toBeNull()
    expect(typed('@sam\nnext line')).toBeNull()
  })

  it('finds by the start of any word of a name, and a name of several words as it is typed', () => {
    const names = (q: string) => peopleMatching(people, q).map(p => p.userId)
    expect(names('sa')).toEqual(['u1', 'u2'])
    expect(names('oka')).toEqual(['u2'])
    expect(names('sam o')).toEqual(['u2'])
    expect(names('sam can you')).toEqual([])
  })

  it('puts the name where the @ was, and the caret after it', () => {
    const text = 'ask @sa about it', caret = 7
    expect(putMention(text, caret, typingMention(text, caret)!, 'Sam Okafor')).toEqual({ text: 'ask @Sam Okafor about it', caret: 16 })
  })
})

describe('whom the words name @SC-2451', () => {
  it('is the longest name that fits, whole words only', () => {
    expect(mentionedIn('@Sam Okafor and @Mia (ops), see this', people)).toEqual(['u2', 'u3'])
    expect(mentionedIn('@Sam, see this', people)).toEqual(['u1'])
    expect(mentionedIn('@Samuel, or sam@Sam', people)).toEqual([])
    expect(mentionedIn('nobody', people)).toEqual([])
  })

  it('never guesses between two people of one name: only the one chosen from the list', () => {
    expect(mentionedIn('@Zoë, see this', people)).toEqual([])
    expect(mentionedIn('@Zoë, see this', people, ['u5'])).toEqual(['u5'])
    // Chosen, then taken out of the words: nobody is told.
    expect(mentionedIn('see this', people, ['u5'])).toEqual([])
  })
})

describe('a name in the text @SC-2451', () => {
  it('is set apart from the words around it', () => {
    expect(splitMentions('Ask @Sam Okafor.', people.map(p => p.name))).toEqual([{ words: 'Ask ', name: null }, { words: '@Sam Okafor', name: 'Sam Okafor' }, { words: '.', name: null }])
    expect(splitMentions('Ask @Sam', [])).toEqual([{ words: 'Ask @Sam', name: null }])
  })

  it('is marked in text, never in a link or in code', () => {
    const text = (value: string) => ({ type: 'text', value })
    const tree = { type: 'root', children: [{ type: 'paragraph', children: [text('Hi @Sam'), { type: 'link', children: [text('@Sam')] }, { type: 'inlineCode', value: '@Sam' }] }] }
    remarkMentions(['Sam'])()(tree as never)
    const [paragraph] = tree.children
    expect(paragraph.children.map(c => c.type)).toEqual(['text', 'emphasis', 'link', 'inlineCode'])
  })
})
