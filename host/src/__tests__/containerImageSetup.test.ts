import { describe, expect, it } from 'vitest'
import { builtImage, chooseImage, type ImageDeps } from './containerImageSetup.global'

function machine(built: string, buildWorks = true) {
  const said: string[] = []
  const builds: number[] = []
  const deps: ImageDeps = {
    contentKey: () => 'k-now',
    builtKey: () => built,
    build: () => { builds.push(1); return buildWorks },
    say: line => { said.push(line) },
  }
  return { deps, said, builds }
}

const BUILT_HOST_IMAGE = builtImage('host')

describe("the host container suite's images", () => {
  it('is HOST_IMAGE when set, built from nothing, and says so', () => {
    const m = machine('')
    expect(chooseImage('host', { HOST_IMAGE: 'mine:1' }, m.deps)).toBe('mine:1')
    expect(m.builds).toEqual([])
    expect(m.said).toEqual(["host container tests: the host service's image is mine:1 (HOST_IMAGE)"])
  })

  it("is the working tree's build, used as it is when its content key is current", () => {
    const m = machine('k-now')
    expect(chooseImage('host', {}, m.deps)).toBe(BUILT_HOST_IMAGE)
    expect(m.builds).toEqual([])
    expect(m.said.at(-1)).toContain(`${BUILT_HOST_IMAGE}, built from the working tree (content k-now)`)
  })

  it('is built first when missing or built from other content, and fails when it cannot be', () => {
    for (const built of ['', 'k-old']) {
      const m = machine(built)
      expect(chooseImage('host', {}, m.deps)).toBe(BUILT_HOST_IMAGE)
      expect(m.builds).toEqual([1])
    }
    expect(() => chooseImage('host', {}, machine('k-old', false).deps)).toThrow(/did not build and start/)
  })

  it("chooses the Fleet Console's the same way, by its own name", () => {
    expect(chooseImage('console', { HOST_IMAGE: 'mine:1', CONSOLE_IMAGE: 'mine:2' }, machine('').deps)).toBe('mine:2')
    const m = machine('k-now')
    expect(chooseImage('console', { HOST_IMAGE: 'mine:1' }, m.deps)).toBe(builtImage('console'))
    expect(m.said.at(-1)).toContain("the Fleet Console's image is imgtest/console:")
  })
})
