import { CLUSTER_PORTS } from '@agenthix/core'
import { inCluster } from '../../agents/cluster/here'
import { ComputersDoor } from '../../computers/door'
import { ASK_COMPUTER, askComputerHere } from '../../computers/ask'
import { helperSetUp, openHelperLink } from '../../computers/helper/place'
import { reportHealthNow, setMachinesAway, setOlderCopies, setProjectLocks } from '../hq/siteHealthReport'
import { hqConnectionManager } from '../hq/hqConnection'
import { loadHomes } from './homes'
import { HomeLinks, setHomeLinks } from './homeLinks'
import { olderCopiesNow, startHomeUpkeep } from './homeUpkeep'
import { onLocksChanged, projectLocks } from './moveLock'
import { keepHomesFile, loadOldCopies } from './placing'

async function computersOnThisMac(): Promise<() => void> {
  const door = new ComputersDoor()
  const close = await openHelperLink(CLUSTER_PORTS.computers, line => door.take(line))
  return () => { close(); door.stop() }
}

/** In the Site's own process, in a cluster: before anything asks where a project's files are. Gives what ends it. */
export async function startHomeLinks(siteId: string): Promise<() => void> {
  if (!inCluster()) return helperSetUp() ? computersOnThisMac() : () => {}
  await loadHomes()
  await loadOldCopies()
  await keepHomesFile()
  const links = new HomeLinks({ siteId, onAwayChanged: reportHealthNow, asks: { [ASK_COMPUTER]: askComputerHere } })
  await links.listen(CLUSTER_PORTS.siteLink)
  hqConnectionManager.onOpen(() => links.hqOpened())
  setHomeLinks(links)
  setMachinesAway(() => links.away())
  setOlderCopies(olderCopiesNow)
  setProjectLocks(projectLocks)
  onLocksChanged(reportHealthNow)
  const door = new ComputersDoor()
  // After setHomeLinks: a call that came before it would take another machine's project for one of this one's.
  await door.listen(CLUSTER_PORTS.computers)
  const stopUpkeep = await startHomeUpkeep()
  return () => { stopUpkeep(); door.stop(); links.stop() }
}
