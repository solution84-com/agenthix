/**
 * How the host service tells a Site's server which cluster it runs in, and how that server is found there (ADR-0240).
 * The host service sets them on its pod; the Site reads them.
 */

/** The label of the pod agents call, which their network rules let them reach. */
export const SITE_POD_LABELS = { 'agenthix.io/part': 'site' } as const

/**
 * A Site has a process of its own for the projects of each machine after the first (ADR-0242), in a pod on the first
 * one: a machine that stops answering then holds up the work on its own projects' files and no other. Its label, and the
 * one that names the machine, which the Site's containers carry too: whose projects' they are.
 */
export const HOME_PART = 'site-home'
export const HOME_LABEL = 'agenthix.io/home'
export const homePodLabels = (machine: string) => ({ 'agenthix.io/part': HOME_PART, [HOME_LABEL]: machine })

export const CLUSTER_ENV = {
  /** The machine whose projects this process works for, by its name in the cluster. It holds their folders. */
  machine: 'CLUSTER_MACHINE',
  /** The addresses of the Site's machines, comma-separated. */
  machines: 'CLUSTER_MACHINES',
  /** The address agents reach the Site at: its service's, which stays when its pod is replaced. */
  siteAddress: 'CLUSTER_SITE_ADDRESS',
  /** The executor image's tools key, which the cluster can't read from an image. */
  executorToolsKey: 'EXECUTOR_TOOLS_KEY',
  /** Only for a process of another machine than the first: where it calls the Site, as `<address>:<port>`. */
  siteLink: 'CLUSTER_SITE_LINK',
  /** And the first machine's folder of packages, which hq sends the Site once for every machine. */
  packages: 'CLUSTER_PACKAGES',
} as const
