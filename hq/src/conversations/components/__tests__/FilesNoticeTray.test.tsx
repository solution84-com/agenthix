// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { filesNoticeText } from '@agenthix/core'

const h = vi.hoisted(() => ({ notice: { data: undefined as unknown }, enabled: [] as boolean[], dismiss: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getFilesNotice: 'getFilesNotice',
  dismissFilesNotice: (...a: unknown[]) => h.dismiss(...a),
  useQuery: (_q: unknown, _a: unknown, o: { enabled: boolean }) => { h.enabled.push(o.enabled); return o.enabled ? h.notice : { data: undefined } },
}))

import { FilesNoticeTray } from '../FilesNoticeTray'

const TEXT = filesNoticeText('Kernel', 'Storefront')
beforeEach(() => { h.notice = { data: { show: true, text: TEXT } }; h.enabled = []; h.dismiss.mockReset().mockResolvedValue(undefined) })
afterEach(cleanup)

describe("a project conversation's one-time files notice", () => {
  it('is not asked for until a file is in the tray', () => {
    render(<FilesNoticeTray conversationId="c1" hasFiles={false} />)
    expect(h.enabled).toEqual([false])
    expect(screen.queryByTestId('files-notice')).toBeNull()
  })

  it('the first time a file is added: what stays, and what a copy into the project shares, with Got it', () => {
    render(<FilesNoticeTray conversationId="c1" hasFiles />)
    expect(screen.getByTestId('files-notice').textContent).toContain(TEXT)
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(h.dismiss).toHaveBeenCalledWith({ conversationId: 'c1' })
    expect(screen.queryByTestId('files-notice')).toBeNull()
  })

  it('not said where hq says it does not concern the person, or once seen', () => {
    h.notice = { data: { show: false, text: null } }
    render(<FilesNoticeTray conversationId="c1" hasFiles />)
    expect(screen.queryByTestId('files-notice')).toBeNull()
  })

  it('Got it that fails still hides it here; nothing stops the person', () => {
    h.dismiss.mockRejectedValue(new Error('HQ did not answer'))
    render(<FilesNoticeTray conversationId="c1" hasFiles />)
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByTestId('files-notice')).toBeNull()
  })
})
