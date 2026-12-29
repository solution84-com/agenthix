/**
 * Proof that the person at the browser is who is signed in, for a setting that a session left open must not change.
 * They type their password, which everyone in hq has; the browser that did so gets a proof worth a few minutes, which
 * hq knows only by its hash. Signing in with an Agenthix account proves nothing here: Agenthix Cloud may send a person
 * straight back without asking them anything, and does not say so.
 */
import { createHash, randomBytes } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import { verifyPassword } from 'wasp/auth/password'
import { guessPassword } from './passwordGuess'

export const PROOF_LIFE_MS = 5 * 60_000

const proofs = new Map<string, { userId: string; until: number }>()
const hash = (proof: string) => createHash('sha256').update(proof).digest('hex')

export async function proveItIsMe(userId: string, password: unknown): Promise<{ proof: string; until: Date }> {
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'Enter your password.')
  const identity = await prisma.authIdentity.findFirst({ where: { providerName: 'username', auth: { userId } }, select: { providerData: true } })
  const hashed = identity ? (JSON.parse(identity.providerData) as { hashedPassword?: unknown }).hashedPassword : undefined
  const guess = await guessPassword(userId, async () => typeof hashed === 'string' && verifyPassword(hashed, password).then(() => true, () => false))
  if (guess === 'too-many') throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes.')
  if (guess === 'wrong') throw new HttpError(400, 'Your password is not right.')
  const now = Date.now()
  for (const [key, p] of proofs) if (p.until <= now) proofs.delete(key)
  const proof = randomBytes(32).toString('base64url')
  proofs.set(hash(proof), { userId, until: now + PROOF_LIFE_MS })
  return { proof, until: new Date(now + PROOF_LIFE_MS) }
}

export function requireProof(userId: string, proof: unknown): void {
  const its = typeof proof === 'string' ? proofs.get(hash(proof)) : undefined
  if (its && its.userId === userId && its.until > Date.now()) return
  throw new HttpError(403, 'Confirm that it is you first, with your password. Nothing was changed.', { code: 'prove' })
}
