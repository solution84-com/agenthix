/** Where this Site's Computers run: its cluster, or the Mac its Docker is on, through the helper there. */
import type { ComputerOf, ComputerSize } from '@agenthix/core'
import { hereInCluster } from '../agents/cluster/here'
import { computerImageName } from '../agents/runtime/agentImage'
import { hostFigures } from '../server/host/hostFigures'
import { Computers, type FoundComputer } from './computers'
import { helperComputers } from './helper/place'
import { roomForComputer, type Room } from './room'

/** Each throws when the place could not be asked: hq then holds on to what it has, where an empty list would lose it. */
export type ComputerPlace = {
  room(size: ComputerSize): Promise<Room>
  /** `ticket`: what it enters with (door.ts). */
  start(id: string, ticket: string, of: ComputerOf, size: ComputerSize): Promise<Room>
  /** Keeps with it what it proves itself with. */
  entered(id: string, secretHash: string): Promise<void>
  /** Every Computer there, one that has ended and was not cleared included. */
  found(): Promise<FoundComputer[]>
  /** With its disk. One that is not there has ended. */
  end(id: string): Promise<void>
}

let cluster: ComputerPlace | undefined
function inTheCluster(): ComputerPlace | null {
  const here = hereInCluster()
  if (!here) return null
  if (!cluster) {
    const its = new Computers(here.api, here.site, computerImageName, () => hostFigures.publicAddresses())
    cluster = { room: size => roomForComputer(here.api, size), start: (...how) => its.start(...how), entered: (...how) => its.entered(...how), found: () => its.found(), end: id => its.end(id) }
  }
  return cluster
}

/** Null where nothing here can run one. */
export const computerPlace = (): ComputerPlace | null => inTheCluster() ?? helperComputers()
