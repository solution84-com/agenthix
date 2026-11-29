/** The line saying a conversation now answers on the organisation's models (adr-0218): names only. */
import { describe, expect, it } from 'vitest'
import { namesLine, organisationModelsLine } from '../organisationModels'

describe("the organisation's models line @SC-2292", () => {
  it('names the agents and who can read, nothing else', () => {
    expect(organisationModelsLine(['Kernel'], ['Mia'])).toBe("Kernel now answers on the organisation's models, since Mia can read this.")
    expect(organisationModelsLine(['Kernel', 'Scout'], ['Mia', 'Leo'])).toBe("Kernel and Scout now answer on the organisation's models, since Mia and Leo can read this.")
  })

  it('cuts names to three and counts the rest', () => {
    expect(namesLine(['Mia', 'Leo', 'Ana', 'Bo', 'Cy'])).toBe('Mia, Leo, Ana and 2 more')
    expect(namesLine(['Mia', 'Leo', 'Ana'])).toBe('Mia, Leo and Ana')
  })
})
