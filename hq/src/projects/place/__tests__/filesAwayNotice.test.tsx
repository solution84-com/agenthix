// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { HELD_FOR_FILES_DISPLAY } from '../../../agents/taskDisplayReason'
import { FILES_AWAY_NOTICE, heldTaskNotice } from '../../pages/taskHeldNotice'
import { FilesAwayNotice } from '../FilesAwayNotice'

it('says the files cannot be reached without stopping anyone, and names the machine only where it is given @SC-2646', () => {
  const { rerender } = render(<FilesAwayNotice name="Storefront" away={{}} />)
  expect(screen.getByRole('status').textContent).toContain("Storefront's files can't be reached right now. Agenthix is trying to reach them.")
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('status').textContent).not.toContain('Fleet Console')
  rerender(<FilesAwayNotice name="Storefront" away={{ machine: 'office-2' }} />)
  expect(screen.getByRole('status').textContent).toContain('office-2')
})

it("says on a waiting task that its files can't be reached, not that no site is there @SC-2646", () => {
  expect(heldTaskNotice({ runState: 'RUN_QUEUED', runStateReason: HELD_FOR_FILES_DISPLAY })).toBe(FILES_AWAY_NOTICE)
})
