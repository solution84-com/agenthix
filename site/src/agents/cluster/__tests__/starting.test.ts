import { expect, it } from 'vitest'
import { startCommand, startInput } from '../starting'

it('gives the environment on the input, its length counted in bytes', () => {
  expect(startInput({ A: '1', B: 'é' }).toString()).toBe('9\nA=1\0B=é\0')
  expect(startInput({}).toString()).toBe('0\n')
})
it('puts no value in the command', () => expect(startCommand(['claude', '-p'], '/projects/p1', '/start')).toEqual(['/start', '-C', '/projects/p1', 'claude', '-p']))
it('refuses what an environment cannot hold, and never repeats a value', () => {
  expect(() => startInput({ 'A=B': 'x' })).toThrow()
  expect(() => startInput({ KEY: 'hidden\0OTHER=1' })).toThrow(/^The value of KEY holds a zero byte\.$/)
})
