import { describe, expect, it, vi } from 'vitest'
import type { SignatureCheck } from '../../images/signatures'
import { answerReview, imageRefusal, imagesOf, OUTSIDE_IMAGES, type PodSpec } from '../review'

const DIGEST = `sha256:${'a'.repeat(64)}`
const OURS = `ghcr.io/solution84-com/agenthix-agent:0.2.1@${DIGEST}`
const says = (check: SignatureCheck) => vi.fn(async () => check)
const signed = () => says({ kind: 'signed', digest: DIGEST })
const review = (spec: PodSpec, kind = 'Pod') => ({ request: { uid: 'u1', kind: { kind }, object: { spec } } })

describe('one image @SC-2621', () => {
  it('passes when it is ours, fixed by digest and signed for the version it names', async () => {
    const verify = signed()
    expect(await imageRefusal(OURS, verify)).toBeNull()
    expect(verify).toHaveBeenCalledWith(`ghcr.io/solution84-com/agenthix-agent@${DIGEST}`, expect.objectContaining({ identity: expect.stringMatching(/@refs\/tags\/v0\.2\.1$/) }))
  })
  it('passes when it is an outside image this release is fixed to, asking nobody', async () => {
    const verify = signed()
    for (const image of OUTSIDE_IMAGES) expect(await imageRefusal(image, verify)).toBeNull()
    expect(verify).not.toHaveBeenCalled()
  })
  it.each([
    ['a tag alone', OURS.replace(/@.*/, ''), 'is not fixed to its content'],
    ['no version', OURS.replace(':0.2.1', ''), 'does not say which published version'],
    ['a local build', OURS.replace('0.2.1', 'dev'), 'does not say which published version'],
    ['another name', `docker.io/library/alpine:0.2.1@${DIGEST}`, 'is not one of the images'],
    ['our name in another registry', `example.com/solution84-com/agenthix-agent:0.2.1@${DIGEST}`, 'is not one of the images'],
    ['nothing', '', 'is not fixed to its content'],
  ])('refuses %s without asking about a signature', async (_what, image, why) => {
    const verify = signed()
    expect(await imageRefusal(image, verify)).toContain(why)
    expect(verify).not.toHaveBeenCalled()
  })
  it.each<[SignatureCheck, string]>([
    [{ kind: 'unsigned' }, 'is not signed'],
    [{ kind: 'wrongSigner' }, 'not as version 0.2.1'],
    [{ kind: 'missing' }, 'has no such image'],
    [{ kind: 'unchecked', reason: 'no network' }, 'could not be checked (no network)'],
    [{ kind: 'signed', digest: `sha256:${'b'.repeat(64)}` }, 'covers other content'],
  ])('refuses %j', async (check, why) => expect(await imageRefusal(OURS, says(check))).toContain(why))
})

describe('a pod @SC-2621', () => {
  it('is judged by every image it brings in', () => {
    expect(imagesOf({
      containers: [{ image: 'a' }], initContainers: [{ image: 'b' }], ephemeralContainers: [{ image: 'c' }],
      volumes: [{ image: { reference: 'd' } }, {}],
    }).sort()).toEqual(['a', 'b', 'c', 'd'])
  })
  it('is refused for one bad image among good ones', async () => {
    const answer = await answerReview(review({ containers: [{ image: OURS }], initContainers: [{ image: 'alpine' }] }), signed())
    expect(answer.response).toMatchObject({ uid: 'u1', allowed: false, status: { code: 403 } })
  })
  it('is allowed when all pass', async () => {
    expect((await answerReview(review({ containers: [{ image: OURS }] }), signed())).response).toEqual({ uid: 'u1', allowed: true })
  })
  it.each([
    ['another kind', review({ containers: [{ image: OURS }] }, 'Deployment')],
    ['no image', review({ containers: [] })],
    ['an image that is not text', review({ containers: [{ image: 7 }] })],
    ['an empty request', {}],
  ])('is refused when it is %s', async (_what, asked) => expect((await answerReview(asked, signed())).response.allowed).toBe(false))
})
