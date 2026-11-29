// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ answer: vi.fn(), show: vi.fn() }))
vi.mock('wasp/client/operations', () => ({ answerAgentJoinRequest: (...a: unknown[]) => h.answer(...a) }))
vi.mock('@agenthix/ui/primitives', async (orig) => ({ ...(await orig<typeof import('@agenthix/ui/primitives')>()), useAttention: () => ({ show: h.show }) }))

import { AgentJoinRequestActions } from '../AgentJoinRequestActions'

beforeEach(() => { h.answer.mockReset().mockResolvedValue({ state: 'added' }); h.show.mockReset() })
afterEach(cleanup)

describe("a project admin's request under Needs you", () => {
  it('Add to Storefront and Not now answer it from the notification', async () => {
    render(<AgentJoinRequestActions notificationId="n1" addLabel="Add to Storefront" />)
    fireEvent.click(screen.getByRole('button', { name: 'Add to Storefront' }))
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ notificationId: 'n1', answer: 'add' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ notificationId: 'n1', answer: 'not_now' }))
    expect(h.show).not.toHaveBeenCalled()
  })

  it('a request whose conversation is gone: the dialog says so, with nothing to retry', async () => {
    h.answer.mockRejectedValue(Object.assign(new Error('That request was not found. Nothing was changed.'), { statusCode: 404 }))
    render(<AgentJoinRequestActions notificationId="n1" addLabel="Add to Storefront" />)
    fireEvent.click(screen.getByRole('button', { name: 'Add to Storefront' }))
    await waitFor(() => expect(h.show).toHaveBeenCalled())
    expect(h.show.mock.calls[0][0]).toMatchObject({ title: 'The agent was not added', text: 'That request was not found. Nothing was changed.' })
    expect(h.show.mock.calls[0][0].retry).toBeUndefined()
  })

  it('HQ not answering: the dialog, with Try again', async () => {
    h.answer.mockRejectedValue(new Error('Network Error'))
    render(<AgentJoinRequestActions notificationId="n1" addLabel="Add to Storefront" />)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(h.show).toHaveBeenCalled())
    expect(h.show.mock.calls[0][0]).toMatchObject({ title: 'The request was not answered' })
    expect(typeof h.show.mock.calls[0][0].retry).toBe('function')
  })
})

describe('who asked, on the join request', () => {
  it('names the asker hq names, "Former member" once erased, and keeps hq’s words from an older hq', async () => {
    const { joinRequestDetail } = await import('../joinRequestWords')
    const detail = 'Someone in a conversation asked for Kernel to work in Storefront.'
    expect(joinRequestDetail({ detail, actor: { id: 'mia', name: 'Mia Kovac', avatarUrl: null } })).toBe('Mia Kovac in a conversation asked for Kernel to work in Storefront.')
    expect(joinRequestDetail({ detail, actor: null })).toBe('Former member in a conversation asked for Kernel to work in Storefront.')
    expect(joinRequestDetail({ detail })).toBe(detail)
    expect(joinRequestDetail({ detail: 'Kernel is wanted in Storefront.', actor: { id: 'mia', name: 'Mia Kovac', avatarUrl: null } })).toBe('Kernel is wanted in Storefront. Asked by Mia Kovac.')
  })
})
