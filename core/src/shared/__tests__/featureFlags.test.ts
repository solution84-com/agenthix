import { describe, it, expect } from 'vitest'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  DEV_FEATURES_SETTING, FEATURE_FLAGS, FEATURE_FLAG_NAMES, FEATURE_STAGES, NO_FEATURE_SWITCHES, devFeatureSwitches, devFeatures,
  featureStates, isDevelopmentBuild, isFeatureOn, isFeatureOnAt, isOnByDefault, isSwitchable, isSwitchableAt,
  parseFeatureSwitches, stageOf, withDevFeatures, type FeatureFlagEntry, type FeatureStage, type FeatureSwitches,
} from '../featureFlags.js'

const DEVELOPMENT = { NODE_ENV: 'development' }
const TEST = { NODE_ENV: 'test' }
const PRODUCTION = { NODE_ENV: 'production' }

// A flag the list does not hold, so every stage can be checked whatever the list holds today.
const on = (stage: FeatureStage, env: { NODE_ENV?: string }, choice?: unknown) =>
  isFeatureOnAt('trial', stage, { env, switches: (choice === undefined ? {} : { trial: choice }) as FeatureSwitches })

describe('the flag list (adr-0172) @SC-1761', () => {
  it('gives every flag a stage, what it holds back and when it goes', () => {
    for (const flag of FEATURE_FLAG_NAMES) {
      const entry = FEATURE_FLAGS[flag] as FeatureFlagEntry
      expect(FEATURE_STAGES).toContain(entry.stage)
      expect(entry.feature.length).toBeGreaterThan(0)
      expect(entry.removeWhen.length).toBeGreaterThan(0)
    }
  })

  it('has two stages, and none for a feature that went live: its flag is removed', () => {
    expect(FEATURE_STAGES).toEqual(['development', 'preview'])
  })

  it('holds usageBilling and marketplace in development @SC-1240', () => {
    expect(FEATURE_FLAGS.usageBilling.stage).toBe('development')
    expect(FEATURE_FLAGS.usageBilling.feature).toMatch(/Cloud/)
    expect(FEATURE_FLAGS.marketplace.stage).toBe('development')
    expect(FEATURE_FLAGS.marketplace.feature).toMatch(/Marketplace/)
  })

  it('holds Agenthix Cloud in development, off in a release whatever the switch (adr-0189) @SC-2128', () => {
    expect(FEATURE_FLAGS.cloud.stage).toBe('development')
    expect(FEATURE_FLAGS.cloud.removeWhen).toBe("Agenthix Cloud's service is open.")
    expect(isFeatureOn('cloud', { env: PRODUCTION, switches: { cloud: true } })).toBe(false)
    expect(isFeatureOn('cloud', { env: DEVELOPMENT, switches: NO_FEATURE_SWITCHES })).toBe(false)
    expect(isFeatureOn('cloud', { env: DEVELOPMENT, switches: { cloud: true } })).toBe(true)
  })
})

describe("the Preview pass's reading of the list (scripts/preview-flags.mjs) @SC-1761", () => {
  it('finds every flag in the list with the stage core gives it', async () => {
    // A computed path, so the compiler does not look for the script's types; it is plain JavaScript run without core.
    const script = pathToFileURL(path.resolve(import.meta.dirname, '../../../../scripts/preview-flags.mjs')).href
    const { flagStagesIn } = (await import(script)) as { flagStagesIn: () => Record<string, string> }
    expect(flagStagesIn()).toEqual(Object.fromEntries(FEATURE_FLAG_NAMES.map(flag => [flag, stageOf(flag)])))
  })
})

describe('the rule, stage by stage @SC-1761', () => {
  it('development: off in development unless switched on; off in production and cannot be switched on', () => {
    expect(on('development', DEVELOPMENT)).toBe(false)
    expect(on('development', DEVELOPMENT, true)).toBe(true)
    expect(on('development', DEVELOPMENT, false)).toBe(false)
    expect(on('development', PRODUCTION)).toBe(false)
    expect(on('development', PRODUCTION, true)).toBe(false)
  })

  it('preview: on in development unless switched off; in production off unless the organisation switches it on', () => {
    expect(on('preview', DEVELOPMENT)).toBe(true)
    expect(on('preview', DEVELOPMENT, false)).toBe(false)
    expect(on('preview', DEVELOPMENT, true)).toBe(true)
    expect(on('preview', PRODUCTION)).toBe(false)
    expect(on('preview', PRODUCTION, true)).toBe(true)
    expect(on('preview', PRODUCTION, false)).toBe(false)
  })

  it('in production a switch can only turn a preview flag on, and off again', () => {
    for (const stage of FEATURE_STAGES) {
      const moves = on(stage, PRODUCTION, true) !== on(stage, PRODUCTION) || on(stage, PRODUCTION, false) !== on(stage, PRODUCTION)
      expect(moves).toBe(stage === 'preview')
    }
  })

  it('a test run is a development build in what it lets be switched, but with no switch runs as shipped', () => {
    for (const stage of FEATURE_STAGES) {
      expect(on(stage, TEST)).toBe(false)
      expect(on(stage, TEST, true)).toBe(true)
      expect(on(stage, TEST, false)).toBe(false)
    }
  })

  it('counts anything not plainly development or a test as production', () => {
    for (const NODE_ENV of ['production', undefined, '', 'staging', 'Development', ' development', 'TEST']) {
      expect(isDevelopmentBuild({ NODE_ENV })).toBe(false)
      expect(on('preview', { NODE_ENV })).toBe(false)
      expect(on('development', { NODE_ENV }, true)).toBe(false)
      expect(on('preview', { NODE_ENV }, true)).toBe(true)
    }
  })

  it('ignores a switch that is not a boolean, or is not the flag\'s own', () => {
    for (const garbage of ['true', 'false', 0, 1, null, {}, [true]]) {
      expect(on('preview', PRODUCTION, garbage)).toBe(false)
      expect(on('development', DEVELOPMENT, garbage)).toBe(false)
      expect(on('preview', DEVELOPMENT, garbage)).toBe(true)
    }
    const inherited = Object.create({ trial: true }) as FeatureSwitches
    expect(isFeatureOnAt('trial', 'preview', { env: PRODUCTION, switches: inherited })).toBe(false)
    for (const switches of [null, undefined, 'trial', 42]) {
      expect(isFeatureOnAt('trial', 'preview', { env: PRODUCTION, switches: switches as unknown as FeatureSwitches })).toBe(false)
    }
  })

  it('isFeatureOn reads the stage from the list', () => {
    expect(isFeatureOn('marketplace', { env: DEVELOPMENT, switches: NO_FEATURE_SWITCHES })).toBe(false)
    expect(isFeatureOn('marketplace', { env: DEVELOPMENT, switches: { marketplace: true } })).toBe(true)
    expect(isFeatureOn('marketplace', { env: PRODUCTION, switches: { marketplace: true } })).toBe(false)
    expect(isFeatureOn('usageBilling', { env: TEST, switches: NO_FEATURE_SWITCHES })).toBe(false)
  })
})

describe('each stage\'s default and switch @SC-1761', () => {
  it('defaults: development on for a preview flag only; production and a test run none', () => {
    expect(FEATURE_STAGES.map(s => isOnByDefault(s, DEVELOPMENT))).toEqual([false, true])
    expect(FEATURE_STAGES.map(s => isOnByDefault(s, PRODUCTION))).toEqual([false, false])
    expect(FEATURE_STAGES.map(s => isOnByDefault(s, TEST))).toEqual([false, false])
  })

  it('switches: any in a development build; in production a preview flag only', () => {
    expect(FEATURE_STAGES.map(s => isSwitchableAt(s, DEVELOPMENT))).toEqual([true, true])
    expect(FEATURE_STAGES.map(s => isSwitchableAt(s, TEST))).toEqual([true, true])
    expect(FEATURE_STAGES.map(s => isSwitchableAt(s, PRODUCTION))).toEqual([false, true])
    for (const flag of FEATURE_FLAG_NAMES) expect(isSwitchable(flag, PRODUCTION)).toBe(isSwitchableAt(stageOf(flag), PRODUCTION))
  })
})

describe('every flag at once @SC-1761', () => {
  it('answers each listed flag: its stage, whether it is on and by default, its switch, and the production screen', () => {
    const facts = { env: DEVELOPMENT, switches: { usageBilling: true } }
    const states = featureStates(facts)
    expect(Object.keys(states).sort()).toEqual([...FEATURE_FLAG_NAMES].sort())
    for (const flag of FEATURE_FLAG_NAMES) {
      expect(states[flag].stage).toBe(stageOf(flag))
      expect(states[flag].on).toBe(isFeatureOn(flag, facts))
      expect(states[flag].shownInProduction).toBe(stageOf(flag) === 'preview')
    }
    expect(states.usageBilling).toEqual({
      stage: 'development', on: true, onByDefault: false, switchable: true, shownInProduction: false, setByDevFeatures: false,
    })
  })

  it('in production, a flag in development is off, takes no switch and is not on the screen', () => {
    const states = featureStates({ env: PRODUCTION, switches: { marketplace: true } })
    expect(states.marketplace).toEqual({
      stage: 'development', on: false, onByDefault: false, switchable: false, shownInProduction: false, setByDevFeatures: false,
    })
  })
})

describe('DEV_FEATURES, a developer\'s flags switched on in a development build @SC-1761', () => {
  const dev = (DEV_FEATURES: string | undefined, NODE_ENV = 'development') => ({ NODE_ENV, DEV_FEATURES })

  it('names the setting DEV_FEATURES', () => {
    expect(DEV_FEATURES_SETTING).toBe('DEV_FEATURES')
  })

  it('reads a comma-separated list of listed flags, spaces and empty names ignored, each once', () => {
    expect(devFeatures(dev('cloud'))).toEqual(['cloud'])
    expect(devFeatures(dev(' marketplace , cloud ,,cloud'))).toEqual(['marketplace', 'cloud'])
    expect(devFeatures(dev(''))).toEqual([])
    expect(devFeatures(dev(undefined))).toEqual([])
  })

  it('ignores a name that is not a listed flag', () => {
    expect(devFeatures(dev('cloud,nope,Cloud,cloud=off'))).toEqual(['cloud'])
  })

  it('counts only in a development build: never in a test run, and never in production', () => {
    for (const NODE_ENV of ['test', 'production', '', 'Development']) expect(devFeatures(dev('cloud', NODE_ENV))).toEqual([])
    expect(devFeatures({ DEV_FEATURES: 'cloud' })).toEqual([])
  })

  it('switches only on: its flags as switches, on top of the organisation\'s, which they override', () => {
    expect(devFeatureSwitches(dev('cloud,nope'))).toEqual({ cloud: true })
    expect(devFeatureSwitches(dev('cloud', 'production'))).toEqual({})
    expect(withDevFeatures({ cloud: false, marketplace: false }, dev('cloud'))).toEqual({ cloud: true, marketplace: false })
    expect(withDevFeatures({ cloud: false }, dev('cloud', 'test'))).toEqual({ cloud: false })
  })

  it('turns a flag on through the rule, a preview flag a developer switched off included', () => {
    expect(isFeatureOnAt('marketplace', 'preview', { env: dev('marketplace'), switches: withDevFeatures({ marketplace: false }, dev('marketplace')) })).toBe(true)
    expect(isFeatureOn('cloud', { env: dev('cloud'), switches: withDevFeatures({ cloud: false }, dev('cloud')) })).toBe(true)
    expect(isFeatureOn('cloud', { env: dev('cloud', 'production'), switches: withDevFeatures({}, dev('cloud', 'production')) })).toBe(false)
  })

  it('marks the flags it set, so the screen can say so', () => {
    const env = dev('cloud')
    const states = featureStates({ env, switches: withDevFeatures({ cloud: false }, env) })
    expect(states.cloud).toMatchObject({ on: true, setByDevFeatures: true })
    expect(states.marketplace).toMatchObject({ on: false, setByDevFeatures: false })
    expect(featureStates({ env: dev('cloud', 'test'), switches: {} }).cloud.setByDevFeatures).toBe(false)
  })
})

describe('switches received from another program @SC-1762', () => {
  it('keeps a listed flag\'s boolean and drops everything else', () => {
    expect(parseFeatureSwitches({ marketplace: true, usageBilling: false })).toEqual({ marketplace: true, usageBilling: false })
    expect(parseFeatureSwitches({ marketplace: 'true', usageBilling: 1, unknownFlag: true })).toEqual({})
    expect(parseFeatureSwitches(JSON.parse('{"__proto__": {"marketplace": true}, "constructor": true}'))).toEqual({})
  })

  it('answers no switches for anything that is not a plain object, and never throws', () => {
    for (const raw of [undefined, null, 'marketplace', 7, true, [true], ['marketplace']]) {
      expect(parseFeatureSwitches(raw)).toEqual({})
    }
    const hostile = new Proxy({}, { getOwnPropertyDescriptor: () => { throw new Error('no') }, get: () => { throw new Error('no') } })
    expect(parseFeatureSwitches(hostile)).toEqual({})
  })
})
