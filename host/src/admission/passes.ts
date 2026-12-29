/**
 * What passed the signing check, kept in a file so that a restart with no network does not refuse images already
 * running (ADR-0241). An entry is an image by its digest and the signer it passed for, so a change of either is asked
 * about again. Only a pass is ever kept. A file that is missing, damaged or not ours is worth nothing: the check then
 * asks again, and refuses what it can't check.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseReference, type Signer } from '../images/published'
import { StateFolder } from '../state/folder'

/** Where the check's own volume is mounted. */
export const PASSES_FOLDER = '/var/lib/admission'
const FILE = 'passed.json'
const FORMAT = 1

/** Far more than the images of every release a Site runs; the oldest goes first. */
export const MOST_PASSES = 500
/** Well over that many entries. A larger file is not one of ours, and is not read. */
const MOST_BYTES = 1024 * 1024

export type Passes = {
  /** `ref` is `<repository>@<digest>`. */
  has(ref: string, signer: Signer): boolean
  add(ref: string, signer: Signer): void
}

type Entry = Signer & { image: string }

const isEntry = (value: unknown): value is Entry => {
  const { image, identity, issuer } = (value ?? {}) as Record<string, unknown>
  return typeof image === 'string' && parseReference(image).digest !== null && typeof identity === 'string' && typeof issuer === 'string'
}

/** The entries a file holds; an error when any part of it is not as we write it. */
function read(file: string): Entry[] {
  if (fs.statSync(file).size > MOST_BYTES) throw new Error('it is larger than any this check writes')
  const value = JSON.parse(fs.readFileSync(file, 'utf8')) as { format?: unknown; passed?: unknown } | null
  if (value?.format !== FORMAT) throw new Error(`it is not in format ${FORMAT}`)
  const { passed } = value
  if (!Array.isArray(passed) || passed.length > MOST_PASSES || !passed.every(isEntry)) throw new Error('its entries are not as this check writes them')
  return passed
}

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err))
const keyOf = (ref: string, { identity, issuer }: Signer) => JSON.stringify([ref, identity, issuer])

/** What the file in `folder` remembers, and adds to it. The one check that runs is its only writer. */
export function passesIn(folder: string, log: (line: string) => void): Passes {
  const state = new StateFolder(folder)
  const entries = new Map<string, Entry>()
  try {
    for (const { image, identity, issuer } of read(path.join(folder, FILE))) entries.set(keyOf(image, { identity, issuer }), { image, identity, issuer })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') log(`Nothing is remembered of the images that passed before: ${reasonOf(err)}`)
  }
  return {
    has: (ref, signer) => entries.has(keyOf(ref, signer)),
    add(ref, signer) {
      entries.set(keyOf(ref, signer), { image: ref, identity: signer.identity, issuer: signer.issuer })
      while (entries.size > MOST_PASSES) entries.delete(entries.keys().next().value!)
      try {
        state.writeJson([FILE], { format: FORMAT, passed: [...entries.values()] })
      } catch (err) {
        // It did pass, so it runs; only a restart will have to ask again.
        log(`An image passed, and that could not be kept: ${reasonOf(err)}`)
      }
    },
  }
}
