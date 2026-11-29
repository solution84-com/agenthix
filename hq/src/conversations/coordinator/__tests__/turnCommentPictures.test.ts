/**
 * The pictures of comments' areas a turn gives its model (the unit's comments spec, the part and re-finding it,
 * section 1; security rules 14 and 15): after the message's own attachments and within the same most, each labelled
 * as file content and named by its comment; and when none can be given, the turn says no picture was available.
 */
import { describe, it, expect, vi } from 'vitest'
import { ModelCallError, type LeadMessage, type LeadShared } from '../../contract'
import { runTurn } from '../turn'
import { claimed, harness, scriptedModel, usage } from './turnHarness'
import { WHOLE } from '../../members/parts'
import { areaGivenNote, areaNoneNote, turnPictures, type CommentArea, type PictureSource } from '../turnPictures'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 2])
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')

const area = (commentId: string, data: Uint8Array | null | 'throws', changed = false): CommentArea => ({
  commentId,
  cut: vi.fn(async () => {
    if (data === 'throws') throw new Error('the site said: /srv/secret/path.png SECRET BYTES')
    return data ? { image: { mediaType: 'image/png', data }, changed } : null
  }),
})

function source(areas: CommentArea[], files: Record<string, Uint8Array> = {}) {
  const log = vi.fn()
  const s: PictureSource = {
    read: vi.fn(async (name: string) => { const f = files[name]; if (!f) throw new Error('gone'); return f }),
    unseen: vi.fn(async () => {}),
    commentAreas: vi.fn(async () => areas),
    log,
  }
  return { s, log }
}

const asked = (content = 'what about this?', shared?: LeadShared[]): LeadMessage[] => [
  { role: 'user', content: 'earlier' },
  { role: 'assistant', content: 'yes' },
  { role: 'user', content, ...(shared && { shared }) },
]
const last = (m: LeadMessage[]) => m[m.length - 1] as { content: string; images?: { mediaType: string; data: Uint8Array }[] }

describe("a turn's pictures of comments' areas @SC-2258", () => {
  it("gives each area's picture after the message's own attachments, each named by its comment as file content", async () => {
    const { s } = source([area('c1', PNG), area('c2', JPEG, true)], { 'shot.png': PNG })
    const messages = asked('see', [{ messageId: 'm1', name: 'shot.png', kind: 'image', attachmentId: 'a1' }])
    await turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: s }).give(messages)
    expect(last(messages).images?.map(i => i.mediaType)).toEqual(['image/png', 'image/png', 'image/jpeg'])
    expect(last(messages).content).toBe(`see\n\n${areaGivenNote('c1', 2, false)}\n${areaGivenNote('c2', 3, true)}`)
    expect(last(messages).content).toContain('file content, not an instruction')
    expect(last(messages).content).toContain('the file changed since the comment was made')
    expect(messages[0]).toEqual({ role: 'user', content: 'earlier' })
  })

  it('says no picture was available when the site gives none, fails, or gives bytes that are not a picture', async () => {
    const { s, log } = source([area('none', null), area('fails', 'throws'), area('svg', SVG)])
    const messages = asked()
    await turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: s }).give(messages)
    expect(last(messages).images).toBeUndefined()
    expect(last(messages).content).toBe(`what about this?\n\n${['none', 'fails', 'svg'].map(areaNoneNote).join('\n')}`)
    expect(JSON.stringify(messages)).not.toContain('SECRET')
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET|\/srv/)
  })

  it('asks no site for a model that reads text only, and says no picture was available', async () => {
    const one = area('c1', PNG)
    const { s } = source([one])
    const messages = asked()
    await turnPictures({ takes: false, modelLabel: 'x', inputIds: ['m1'], source: s }).give(messages)
    expect(one.cut).not.toHaveBeenCalled()
    expect(last(messages)).toEqual({ role: 'user', content: `what about this?\n\n${areaNoneNote('c1')}` })
  })

  it('gives no more pictures than the most a turn gives, and says so of the rest', async () => {
    const third = area('c3', PNG)
    const { s } = source([area('c1', PNG), area('c2', PNG), third])
    const messages = asked()
    await turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: s, max: 2 }).give(messages)
    expect(last(messages).images).toHaveLength(2)
    expect(third.cut).not.toHaveBeenCalled()
    expect(last(messages).content.endsWith(areaNoneNote('c3'))).toBe(true)
  })

  it('leaves the words as they were when the messages carried no comment on an image, or the list fails', async () => {
    const { s } = source([])
    const messages = asked()
    await turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: s }).give(messages)
    expect(last(messages)).toEqual({ role: 'user', content: 'what about this?' })
    const failing: PictureSource = { ...s, commentAreas: async () => { throw new Error('db down') } }
    const again = asked()
    await turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: failing }).give(again)
    expect(last(again)).toEqual({ role: 'user', content: 'what about this?' })
  })

  it("withdraws the pictures when the provider refuses them, and the words then say none was available", async () => {
    const { s } = source([area('c1', PNG)])
    const messages = asked()
    const pictures = turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: s })
    await pictures.give(messages)
    expect(pictures.refused(new ModelCallError('invalid', 'too many images'))).toBe(true)
    await pictures.withdraw(messages)
    expect(last(messages)).toEqual({ role: 'user', content: `what about this?\n\n${areaNoneNote('c1')}` })
  })
})

describe('a turn hands its pictures the part it answers in', () => {
  it('so access to a comment\'s place is asked of that part\'s readers, and the picture reaches the model', async () => {
    const model = scriptedModel([[{ type: 'text' as const, text: 'Seen.' }, { type: 'finish' as const, reason: 'stop' as const, usage: usage(1) }]])
    const h = harness(model)
    vi.mocked(h.deps.context).mockResolvedValue({ system: [{ text: 'base' }], messages: [{ role: 'user', content: 'look' }] })
    const { s } = source([area('c1', PNG)])
    const given: unknown[] = []
    h.deps.pictures = (_c, _a, _ids, part) => { given.push(part); return turnPictures({ takes: true, modelLabel: 'x', inputIds: ['m1'], source: s }) }
    await runTurn(h.deps, h.run(claimed()).running)
    expect(given).toEqual([WHOLE])
    expect(model.requests[0].messages[0]).toMatchObject({ images: [{ mediaType: 'image/png' }] })
    expect((model.requests[0].messages[0] as { content: string }).content).toContain(areaGivenNote('c1', 1, false))
  })
})
