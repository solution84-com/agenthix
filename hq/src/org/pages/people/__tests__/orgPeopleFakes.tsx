/**
 * What the organisation's People pages' tests stand in for (orgPeoplePages.test.tsx, orgPersonActions.test.tsx): the
 * server's answers and actions, by name, and the page's layout; and the people they show. Wired with
 * `vi.mock('<module>', () => import('./orgPeopleFakes').then((m) => m.<part>))`.
 */
import React from 'react'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi } from 'vitest'

export const data: Record<string, unknown> = {}
// A read that failed through its retries, by query name.
export const errors: Record<string, unknown> = {}
export const actions: Record<string, ReturnType<typeof vi.fn>> = {}
export const action = (name: string) => (actions[name] ??= vi.fn().mockResolvedValue({ ok: true }))

const op = (name: string) => ({ name })

export const operations = {
  getDemoInfo: 'getDemoInfo',
  getUserSettings: op('getUserSettings'), getOrgPeople: op('getOrgPeople'), getOrgPerson: op('getOrgPerson'), getRemovalHandovers: op('getRemovalHandovers'),
  getProjectMembers: op('getProjectMembers'), getProjects: op('getProjects'),
  updateUserRole: op('updateUserRole'), revokeInvite: op('revokeInvite'), removePerson: op('removePerson'),
  erasePerson: op('erasePerson'), getErasedProjectCount: op('getErasedProjectCount'), getFilesThatStay: op('getFilesThatStay'), reactivatePerson: op('reactivatePerson'), createInvite: op('createInvite'), createPasswordResetLink: op('createPasswordResetLink'),
  addProjectMember: op('addProjectMember'), setProjectMemberRole: op('setProjectMemberRole'),
  setPersonName: op('setPersonName'), uploadPersonPicture: op('uploadPersonPicture'), removePersonPicture: op('removePersonPicture'), savePictures: op('savePictures'),
  useQuery: (o: { name: string }) => ({ data: data[o.name], isLoading: data[o.name] === undefined && !errors[o.name], error: errors[o.name], dataUpdatedAt: 0, refetch: () => {} }),
  useAction: (o: { name: string }) => action(o.name),
}

export const appLayout = {
  AppLayout: (p: { children: React.ReactNode; title?: string; action?: React.ReactNode }) => <div><h1>{p.title}</h1>{p.action}{p.children}</div>,
}

export const person = (userId: string, name: string, handle: string | null, state: 'active' | 'left' | 'erased' = 'active') =>
  ({ userId, name, handle, avatarUrl: null, state })
export const dana = person('u1', 'Dana Whitfield', 'dana')
export const row = (p: ReturnType<typeof person>, extra = {}) =>
  ({ person: p, orgRole: 'MEMBER', projectCount: 2, joinedAt: new Date('2026-01-05'), leftAt: null, isMe: false, ...extra })

export const at = (path: string, el: React.ReactElement, route: string) =>
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={el} /></Routes></MemoryRouter>)
