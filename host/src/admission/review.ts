/**
 * Whether a pod may run, by its images (ADR-0117, ADR-0241): each is a published image of ours whose signature passes,
 * or one of the outside images this release is fixed to. The check is the host service's own (images/signatures.ts);
 * this decides what is asked of it and answers Kubernetes.
 *
 * A pod names each image by its version and its digest, `<repository>:<version>@sha256:…`. The version says which
 * release's signature is expected, and the digest is what the machine fetches, so what runs is what was checked: a tag
 * alone, which the registry may move between the check and the start, is refused.
 */
import type { SignatureCheck } from '../images/signatures'
import { isPublishedVersion, parseReference, POSTGRES_IMAGE, trustedSigners, type Signer } from '../images/published'
import { KUBEVIRT } from '../cluster/pins'
import type { Passes } from './passes'

/** Outside images that may run beside ours, each fixed by digest: the databases', and what KubeVirt runs a VM in. */
export const OUTSIDE_IMAGES: readonly string[] = [POSTGRES_IMAGE, KUBEVIRT.images.VIRT_LAUNCHER_IMAGE]

export type VerifySignature = (ref: string, signer: Signer) => Promise<SignatureCheck>

type Container = { image?: unknown }
export type PodSpec = {
  containers?: Container[]
  initContainers?: Container[]
  ephemeralContainers?: Container[]
  volumes?: { image?: { reference?: unknown } }[]
}

/** Every image a pod brings in: its containers of each kind, and any it mounts as a volume. */
export function imagesOf(spec: PodSpec): string[] {
  const containers = [...(spec.initContainers ?? []), ...(spec.containers ?? []), ...(spec.ephemeralContainers ?? [])].map(c => c.image)
  const volumes = (spec.volumes ?? []).filter(v => v.image).map(v => v.image!.reference)
  return [...new Set([...containers, ...volumes].map(i => (typeof i === 'string' ? i : '')))]
}

const outside = new Set(OUTSIDE_IMAGES.map(ref => {
  const { name, digest } = parseReference(ref)
  return `${name}@${digest}`
}))

/** Why an image may not run; null when it may. */
export async function imageRefusal(image: string, verify: VerifySignature): Promise<string | null> {
  const { name, tag, digest } = parseReference(image)
  if (!digest) return `${image || 'An image with no name'} is not fixed to its content by a digest`
  if (outside.has(`${name}@${digest}`)) return null
  if (!tag || !isPublishedVersion(tag)) return `${image} does not say which published version it is`
  const signers = trustedSigners(image, tag)
  if (!signers.length) return `${image} is not one of the images this release runs`
  let last: SignatureCheck = { kind: 'unsigned' }
  for (const signer of signers) {
    last = await verify(`${name}@${digest}`, signer)
    if (last.kind === 'signed' && last.digest === digest) return null
  }
  switch (last.kind) {
    case 'signed': return `${image}: the signature covers other content`
    case 'wrongSigner': return `${image} is signed, but not as version ${tag} of this release's publisher`
    case 'unsigned': return `${image} is not signed`
    case 'missing': return `${image}: the registry has no such image`
    case 'unchecked': return `${image}: its signature could not be checked (${last.reason})`
  }
}

/** Remembers what passed, which holds for good: a digest is its content, and a signature is not taken back. */
export function remembering(verify: VerifySignature, passes: Passes): VerifySignature {
  return async (ref, signer) => {
    const { digest } = parseReference(ref)
    if (digest && passes.has(ref, signer)) return { kind: 'signed', digest }
    const result = await verify(ref, signer)
    if (result.kind === 'signed' && result.digest === digest) passes.add(ref, signer)
    return result
  }
}

type AdmissionReview = {
  request?: { uid?: unknown; kind?: { kind?: unknown }; object?: { spec?: PodSpec } }
}

/** Kubernetes' answer for one request. Anything that is not a pod it can read is refused. */
export async function answerReview(review: AdmissionReview, verify: VerifySignature) {
  const uid = typeof review?.request?.uid === 'string' ? review.request.uid : ''
  const answer = (allowed: boolean, message?: string) => ({
    apiVersion: 'admission.k8s.io/v1',
    kind: 'AdmissionReview',
    response: { uid, allowed, ...(message ? { status: { code: 403, message } } : {}) },
  })
  const spec = review?.request?.kind?.kind === 'Pod' ? review.request.object?.spec : undefined
  if (!uid || !spec) return answer(false, 'Only a pod can be checked here')
  const images = imagesOf(spec)
  if (!images.length) return answer(false, 'The pod names no image')
  const refusals = (await Promise.all(images.map(i => imageRefusal(i, verify)))).filter(r => r !== null)
  return refusals.length ? answer(false, refusals.join('; ')) : answer(true)
}
