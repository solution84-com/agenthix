/** This project's own published agent image, at one released version. */
export const AGENT = 'ghcr.io/solution84-com/agenthix-agent'
/** What release 0.2.1 published and signed. */
export const AGENT_IMAGE = `${AGENT}:0.2.1@sha256:6a8b5646d4276144a80f4aca744aaec5674dfee40882129a7eadf215e9bdc4b6`
/** The same release's image for one processor type, which the release signs only as part of the whole. */
export const ONE_PLATFORM = 'sha256:7bf00ce757c92478b89796f257d7d2af818a081a1d3617da95146578088ef6db'
/** What release 0.2.0 published and signed. */
export const OTHER_VERSION = 'sha256:e022dc6e5d4dfe3a14b8eb5205416bfc9fbc647369621a03b4b2872e5712e448'
/** What release 0.1.0 published. No test runs it, so no machine of the cluster holds its content. */
export const NEVER_RUN = 'sha256:cbf7503a1031a12164ad3522a198975251d54536f51fa7f96e7891fe58590b8f'
