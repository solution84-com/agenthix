// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TaskRunButton } from '../TaskRunAt'

afterEach(cleanup)

it('is as wide as its words, or as what holds it', () => {
  const on = { onRunNow: () => {}, onRunAt: () => {} }
  render(<TaskRunButton {...on} />)
  expect(screen.getByRole('button', { name: 'Run' }).className).not.toContain('w-full')
  cleanup()
  render(<TaskRunButton {...on} wide />)
  expect(screen.getByRole('button', { name: 'Run' }).className).toContain('w-full')
})
