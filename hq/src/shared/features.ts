/**
 * What the *Features* screen and a refusal call each flag, and the one line explaining it (live preview spec section 7,
 * *The Features screen*). Typed from core's list, so adding or removing a flag is a compile error until it has words.
 */
import type { FeatureFlag, FeatureStage } from '@agenthix/core'

export const FEATURE_WORDS: Record<FeatureFlag, { title: string; line: string }> = {
  cloud: {
    title: 'Agenthix Cloud',
    line: 'Connect HQ to Agenthix Cloud for its models and voice, sign-in with an Agenthix account, and sites it runs.',
  },
  usageBilling: {
    title: 'Usage billing',
    line: 'Agenthix Cloud reports the actual cost of each call it carries, and the usage report shows it.',
  },
  marketplace: {
    title: 'Marketplace',
    line: "The Library's Marketplace, for finding and installing skills and templates from a hosted registry.",
  },
  livePreview: {
    title: 'Live preview',
    line: "Run a branch's app on a site and see it beside the conversation while the agent works on it.",
  },
  voiceBridge: {
    title: 'Voice bridge',
    line: 'In a voice conversation, the agent keeps listening when a person has not finished, and opens a slow reply with one short sentence.',
  },
  voiceListener: {
    title: 'Adaptive voice listening',
    line: 'In a voice conversation, a fast model listens as the person speaks: it hums, acknowledges, answers small things itself, and hands everything else to the agent with a short hold line.',
  },
}

/**
 * One line per stage, shown above the list: production lists and explains only Preview. When a feature goes live its
 * flag is removed, so it has no stage and no switch.
 */
export const STAGE_WORDS: Record<FeatureStage, { label: string; line: string }> = {
  development: {
    label: 'In development',
    line: 'Being built, and it may break. Not available outside a development build; off here unless you switch it on.',
  },
  preview: {
    label: 'Preview',
    line: 'Stable enough to try early. Off until an admin switches it on for the whole organisation, and it can be switched off again.',
  },
}

/** One flag as `getFeatures` answers it. */
export type FeatureRow = {
  flag: FeatureFlag
  stage: FeatureStage
  on: boolean
  onByDefault: boolean
  /** Whether this build offers a switch for it (to an admin). */
  switchable: boolean
  /** Whether the production screen lists it: a flag in preview. */
  shownInProduction: boolean
  /** Whether a developer's `DEV_FEATURES` switched it on in this development build; its switch then has no say. */
  setByDevFeatures: boolean
  /** Who last switched it and when; only an admin is told, and null when nobody has. */
  changed: { by: string | null; at: string } | null
}

export type FeaturesAnswer = {
  /** A development build lists and switches every flag; production only those in preview. */
  development: boolean
  isAdmin: boolean
  flags: FeatureRow[]
}
