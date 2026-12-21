/**
 * The space pages drawn at an address, as the router routes them, and reading them: what SpaceOverviewProjects.test.tsx
 * and SpaceProjectsStates.test.tsx share. Each test file mocks the pages' pieces itself (spacePageFakes.tsx).
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { SpaceViewOf } from '../../spaceView'
import { SpaceOverviewPage } from '../SpaceOverviewPage'
import { SpaceProjectsPage, YourSpaceProjectsPage } from '../SpaceProjectsPage'
import { h } from './spacePageFakes'

export function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname + l.search}</output> }

export function show(path: string, view?: SpaceViewOf) {
  if (view) h.space = { data: view }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/spaces/:spaceKey" element={<SpaceOverviewPage />} />
        <Route path="/spaces/:spaceKey/projects" element={<SpaceProjectsPage />} />
        <Route path="/space/projects" element={<YourSpaceProjectsPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  )
}
export const projectNames = () => screen.queryAllByTestId('space-project').map(p => p.getAttribute('data-name'))
export const text = () => document.body.textContent ?? ''
