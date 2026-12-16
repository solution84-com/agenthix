import { describe, expect, it } from 'vitest'
import { cloudFeatureOn } from '../flag'

describe("the host service's Cloud flag (adr-0236)", () => {
  it('is off in a development build until a developer names it in DEV_FEATURES', () => {
    expect(cloudFeatureOn({ NODE_ENV: 'development' })).toBe(false)
    expect(cloudFeatureOn({ NODE_ENV: 'development', DEV_FEATURES: 'cloud' })).toBe(true)
    expect(cloudFeatureOn({ NODE_ENV: 'development', DEV_FEATURES: ' marketplace , cloud ' })).toBe(true)
    expect(cloudFeatureOn({ NODE_ENV: 'development', DEV_FEATURES: 'marketplace,nope' })).toBe(false)
  })

  it('ignores DEV_FEATURES in production, the image, and in a test run, which runs as shipped', () => {
    expect(cloudFeatureOn({ NODE_ENV: 'production', DEV_FEATURES: 'cloud' })).toBe(false)
    expect(cloudFeatureOn({ DEV_FEATURES: 'cloud' })).toBe(false)
    expect(cloudFeatureOn({ NODE_ENV: 'test', DEV_FEATURES: 'cloud' })).toBe(false)
  })
})
