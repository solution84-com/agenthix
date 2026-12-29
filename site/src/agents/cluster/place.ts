/** What the site knows of the cluster it runs in. No imports: what an agent's request can reach imports this. */

export type SiteEndpoints = {
  /** The namespace the Site's own parts run in. */
  namespace: string
  /** The pods an agent may call there, by label, and the ports they answer on. */
  labels: Record<string, string>
  ports: number[]
}

/** What the Site knows of its cluster. */
export type ClusterSite = {
  /** The machine that holds the Site's folders, by its name in the cluster. */
  machine: string
  /** The Site's folder, at the same path on the machine as here. */
  root: string
  /** The Site's own parts that an agent may call. */
  endpoints: SiteEndpoints
  /** The name agents call the Site by, and the address it leads to in the cluster. */
  called: { name: string; address: string }
  /** The addresses of the Site's machines known as it started; siteMachines.ts asks for those it has now. */
  machines: string[]
}

/** Nothing listens there: a pod told to ask it finds no name but those its hosts file holds. */
export const NO_NAME_SERVER = '127.0.0.1'
