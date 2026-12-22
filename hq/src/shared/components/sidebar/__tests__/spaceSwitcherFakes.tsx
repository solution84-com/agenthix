/**
 * What the space switcher's tests stand in for (SpaceSwitcher.test.tsx, SpaceSwitcherMenu.test.tsx): the server's reads
 * of the spaces, the pins and Recent, and the actions pressed. Wired with
 * `vi.mock('<module>', () => import('./spaceSwitcherFakes').then((m) => m.<part>))`.
 */
import { vi } from 'vitest'

export const reads = {
  spaces: {} as { data?: unknown; error?: Error | null },
  pins: {} as { data?: unknown; error?: Error | null },
  recent: {} as { data?: unknown; error?: Error | null },
  asked: [] as unknown[],
  refetch: vi.fn(),
  refetchRecent: vi.fn(),
  pressed: [] as [string, unknown][],
}

export const operations = {
  getSpaces: 'getSpaces', getProjects: 'getProjects', getPins: 'getPins', getPanelList: 'getPanelList', getProjectSpaces: 'getProjectSpaces',
  pinItem: 'pinItem', unpinItem: 'unpinItem',
  useQuery: (q: string, args?: unknown) => q === 'getSpaces'
    ? { data: reads.spaces.data, error: reads.spaces.error ?? null, refetch: reads.refetch }
    : q === 'getPins'
      ? { data: reads.pins.data, error: reads.pins.error ?? null, dataUpdatedAt: 0, refetch: vi.fn() }
      : q === 'getPanelList'
        ? (reads.asked.push(args), { data: reads.recent.data, error: reads.recent.error ?? null, refetch: reads.refetchRecent })
        : { data: undefined, error: null, refetch: vi.fn() },
  useAction: (a: string) => async (args: unknown) => { reads.pressed.push([a, args]) },
}
