/**
 * `@agenthix/core/testing`: for test suites only, never a server or a page. A feature's own tests switch its flag on
 * with `withFeature`, and a suite records and summarises an in-development feature's failures (adr-0236). Node-only.
 * What it switches on is read only in a test run (`NODE_ENV` exactly `test`), so a production build ignores it.
 */
export { withFeature } from './withFeature.js'
export * from './developmentFailures.js'
