/** The roadmap over dates, as it is drawn (roadmap.md RD19c, RD19f): bars and what a drag changes, and a frame whose rows stay as they are while its width changes. */
import { useState, type ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHART_FROM_PX, chartView, dayAtScroll, DAY_MS, MilestoneBlock, MilestoneFlag, NAME_DEFAULT_PX, NoDate, PX_PER_DAY, scrollToDay, shortDates, SprintBars, STEP_DAYS, TaskBar, TimelineChart, TimelineOpener, TimelineRow, todayUtc, useCovered,
  type TimelineChartProps, type TimelineTaskData,
} from '../index'
import type { TaskBarProps } from '../TaskBar'

/** Thursday 8 October 2026, the viewer's own noon. */
const NOW = new Date(2026, 9, 8, 12, 0, 0)
const TODAY = todayUtc(NOW)
const WIDE = 2100
const weekView = (viewport = WIDE) => chartView('week', null, TODAY, viewport)

let viewport = WIDE
let resized: (() => void)[] = []
/** A day is 100 px on the chart's track, so a drag of 100 px is a day; everything else is as wide as the viewport. */
beforeEach(() => {
  viewport = WIDE
  resized = []
  vi.stubGlobal('ResizeObserver', class { constructor(private readonly told: () => void) {} observe() { resized.push(this.told) } disconnect() { resized = resized.filter(r => r !== this.told) } })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const v = weekView(viewport), width = this.getAttribute('data-testid') === 'timeline-track' ? ((v.to - v.from) / DAY_MS) * 100 : viewport
    return { width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })
const widen = (width: number) => act(() => { viewport = width; for (const told of resized) told() })

const frame = (children: ReactNode, over: Partial<TimelineChartProps> = {}) =>
  <TimelineChart label="Roadmap over dates" scale="week" onScale={vi.fn()} now={NOW} covers={null} {...over}>{children}</TimelineChart>
const task = (over: Partial<TimelineTaskData> = {}): TimelineTaskData => ({ id: 'a', title: 'Table', state: 'TODO', start: null, due: null, beneath: null, ...over })
function bar(over: Partial<TimelineTaskData> = {}, props: Partial<TaskBarProps> = {}) {
  const on = { onOpen: vi.fn(), onChangePlan: vi.fn(), onChangeStart: vi.fn() }
  render(frame(<TimelineRow name="Table" track={<TaskBar task={task(over)} {...on} {...props} />} />))
  return on
}
const pointer = (target: Element | Window, type: string, clientX: number) => act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, button: 0 })) })
function drag(el: Element, dx: number) {
  pointer(el, 'pointerdown', 500)
  pointer(window, 'pointermove', 500 + dx)
  pointer(window, 'pointerup', 500 + dx)
}
const centre = (iso: string) => ((Date.parse(iso) - weekView().from) / DAY_MS + 0.5) / ((weekView().to - weekView().from) / DAY_MS) * 100
const ends = (id: string) => { const { left, width } = screen.getByTestId(id).style; return [parseFloat(left), parseFloat(left) + parseFloat(width)] }

describe('a task’s dates @SC-554 @SC-566', () => {
  it('are a bar from its start to its due date, which says them; a press opens the task, the end of a drag doesn’t', () => {
    const on = bar({ start: '2026-10-12', due: '2026-10-14' })
    expect(screen.getByRole('button', { name: 'Table, Mon 12 Oct to Wed 14 Oct, open' })).toBe(screen.getByTestId('bar-a'))
    drag(screen.getByTestId('bar-a'), 100)
    fireEvent.click(screen.getByTestId('bar-a'))
    expect(on.onOpen).not.toHaveBeenCalled()
  })

  it('are a ◆ with the date where there is one', () => {
    bar({ due: '2026-10-20' })
    expect(screen.getByRole('button', { name: 'Table, due Tue 20 Oct, open' }).textContent).toBe('20 Oct')
    cleanup()
    bar({ start: '2026-10-21' })
    expect(screen.getByRole('button', { name: 'Table, starts Wed 21 Oct, open' })).toBeTruthy()
    expect(screen.getAllByTestId('diamond')).toHaveLength(1)
  })

  it('are, without both, a lighter bar over its subtasks’, to its own ◆ or past it where theirs go on; only the ◆ is reached', () => {
    const beneath = { from: '2026-10-10', to: '2026-10-14' }, halfDay = centre('2026-10-11') - centre('2026-10-10')
    const on = bar({ due: '2026-10-20', beneath })
    expect(ends('spread-a')[0]).toBeCloseTo(centre('2026-10-10') - halfDay / 2)
    expect(ends('spread-a')[1]).toBeCloseTo(centre('2026-10-20'))
    expect(screen.getByRole('button', { name: 'Table, due Tue 20 Oct, its subtasks, Sat 10 Oct to Wed 14 Oct, open' })).toBe(screen.getByTestId('date-a'))
    expect(screen.getByTestId('spread-a').getAttribute('aria-hidden')).toBe('true')
    drag(screen.getByTestId('spread-a'), 100)
    expect(on.onChangePlan).not.toHaveBeenCalled()
    cleanup()
    bar({ due: '2026-10-12', beneath })
    expect(ends('spread-a')[1]).toBeCloseTo(centre('2026-10-14') + halfDay / 2)
    cleanup()
    // With none of its own it is reached by its lighter bar, and they are theirs to change.
    const theirs = bar({ beneath })
    drag(screen.getByRole('button', { name: 'Table, its subtasks, Sat 10 Oct to Wed 14 Oct, open' }), 100)
    expect(theirs.onChangePlan).not.toHaveBeenCalled()
    cleanup()
    bar({ start: '2026-10-01', due: '2026-10-20', beneath })
    expect(screen.queryByTestId('spread-a')).toBeNull()
  })

  it('say Late past the due date until it is done', () => {
    bar({ due: '2026-10-05' })
    expect(screen.getByRole('button', { name: 'Table, due Mon 5 Oct, late, open' }).textContent).toBe('Late · 5 Oct')
    cleanup()
    bar({ start: '2026-10-01', due: '2026-10-06' })
    expect(screen.getByText('Late · 6 Oct')).toBeTruthy()
    cleanup()
    bar({ due: '2026-10-05', state: 'DONE' })
    bar({ id: 'b', due: '2026-10-08' })
    expect(screen.queryByText(/Late/)).toBeNull()
  })

  it('have the work done and the start time apart from them', () => {
    const slice = { runId: 'r', taskId: 'a', status: 'COMPLETED', start: '2026-10-12T09:00:00Z', end: '2026-10-12T17:00:00Z' }
    bar({ start: '2026-10-05', due: '2026-10-07' }, { slices: [slice], startAt: '2026-10-09T09:00:00Z' })
    expect(screen.getByTestId('bar-a').contains(screen.getByTestId('slice'))).toBe(false)
    expect(screen.getByTestId('play-a').textContent).toBe('▶')
  })
})

describe('a drag @SC-567', () => {
  const planned = { start: '2026-10-12', due: '2026-10-14' }
  it('moves both dates, one end, or a date that is alone, and nothing else', () => {
    const on = bar(planned)
    drag(screen.getByTestId('bar-a'), 200)
    expect(on.onChangePlan).toHaveBeenLastCalledWith({ planStart: '2026-10-14', planFinish: '2026-10-16' })
    drag(screen.getByTestId('finish-a'), 100)
    expect(on.onChangePlan).toHaveBeenLastCalledWith({ planStart: '2026-10-12', planFinish: '2026-10-15' })
    drag(screen.getByTestId('start-a'), -100)
    expect(on.onChangePlan).toHaveBeenLastCalledWith({ planStart: '2026-10-11', planFinish: '2026-10-14' })
    expect(on.onChangeStart).not.toHaveBeenCalled()
    cleanup()
    const one = bar({ due: '2026-10-12' })
    drag(screen.getByTestId('date-a'), 200)
    expect(one.onChangePlan).toHaveBeenCalledWith({ planFinish: '2026-10-14' })
  })

  it('moves the start time by whole days, keeping its time of day', () => {
    const on = bar(planned, { startAt: '2026-10-09T09:00:00Z' })
    drag(screen.getByTestId('play-a'), 100)
    expect(on.onChangeStart.mock.calls.map(([at]) => (at as Date).toISOString())).toEqual(['2026-10-10T09:00:00.000Z'])
    expect(on.onChangePlan).not.toHaveBeenCalled()
  })

  it('isn’t there where the change isn’t given', () => {
    bar(planned, { onChangePlan: undefined, onChangeStart: undefined, startAt: '2026-10-09T09:00:00Z' })
    expect(screen.queryByTestId('finish-a')).toBeNull()
    expect(screen.getByTestId('bar-a').className).not.toMatch(/cursor-grab/)
  })
})

describe('the rows beside a chart @SC-566', () => {
  it('a milestone has its ⚑ on its date and a line down through its rows; sprints are bars; no date is said', () => {
    render(frame(
      <>
        <TimelineRow name="Sprints" track={<SprintBars sprints={[{ id: 's', label: 'Sprint 12', startDate: '2026-10-05', finishDate: '2026-10-18', finishedAt: null }]} />} />
        <MilestoneBlock date="2026-10-15"><TimelineRow name="Live" track={<MilestoneFlag name="Live" date="2026-10-15" />} /></MilestoneBlock>
        <MilestoneBlock date={null}><TimelineRow name="Some day" track={<NoDate />} /></MilestoneBlock>
        <MilestoneBlock date="2030-01-01"><TimelineRow name="Far" track={<MilestoneFlag name="Far" date="2030-01-01" />} /></MilestoneBlock>
      </>,
    ))
    expect(screen.getByRole('img', { name: 'Live, Thu 15 Oct' }).textContent).toBe('⚑15 Oct')
    expect([screen.getAllByTestId('milestone-flag').length, screen.getAllByTestId('milestone-line').length]).toEqual([1, 1])
    expect(screen.getByText('Sprint 12')).toBeTruthy()
    expect(screen.getByText('No date')).toBeTruthy()
  })

  it('makes the names wider and narrower from their edge, by the arrow keys or a drag, and keeps it at the end', () => {
    const onNamePx = vi.fn()
    render(frame(null, { namePx: 300, onNamePx }))
    const edge = screen.getByRole('separator', { name: 'Width of the names' })
    expect([edge.tabIndex, edge.getAttribute('aria-valuenow')]).toEqual([0, '300'])
    for (const [key, width] of [['ArrowRight', 324], ['ArrowLeft', 276], ['Home', 160], ['End', 640]] as const) {
      fireEvent.keyDown(edge, { key })
      expect(onNamePx, key).toHaveBeenLastCalledWith(width, true)
    }
    pointer(edge, 'pointerdown', 300)
    pointer(edge, 'pointermove', 350)
    expect(onNamePx).toHaveBeenLastCalledWith(350, false)
    pointer(edge, 'pointerup', 360)
    expect(onNamePx).toHaveBeenLastCalledWith(360, true)
    fireEvent.doubleClick(edge)
    expect(onNamePx).toHaveBeenLastCalledWith(NAME_DEFAULT_PX, true)
  })
})

describe('moving the chart @SC-566', () => {
  const scroller = () => screen.getByTestId('timeline-scroller')
  const home = () => scrollToDay(weekView(), TODAY, WIDE, NAME_DEFAULT_PX)

  it('opens at today, and goes back and on by the scale, and to today again', () => {
    const scrollTo = vi.fn()
    Element.prototype.scrollTo = scrollTo as never
    const onScale = vi.fn()
    render(frame(null, { onScale }))
    expect(scroller().scrollLeft).toBe(home())
    const step = STEP_DAYS.week * PX_PER_DAY.week
    for (const [name, left] of [['Forward', home() + step], ['Back', home() - step], ['Today', home()]] as const) {
      fireEvent.click(screen.getByRole('button', { name }))
      expect(scrollTo, name).toHaveBeenLastCalledWith({ left, behavior: 'smooth' })
    }
    fireEvent.click(screen.getByRole('radio', { name: 'Quarter' }))
    expect(onScale).toHaveBeenCalledWith('quarter')
    delete (Element.prototype as { scrollTo?: unknown }).scrollTo
  })

  it('tells the day at its left edge once it rests, and opens on the one it is given', () => {
    vi.useFakeTimers()
    const onFrom = vi.fn()
    render(frame(null, { from: '2026-10-12', onFrom }))
    const given = scroller().scrollLeft
    expect(dayAtScroll(weekView(), given)).toBe(Date.parse('2026-10-12'))
    for (const days of [1, 2, 3]) { scroller().scrollLeft = given + days * PX_PER_DAY.week; fireEvent.scroll(scroller()) }
    expect(onFrom).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(500) })
    expect(onFrom.mock.calls).toEqual([['2026-10-15']])
    scroller().scrollLeft = home()
    fireEvent.scroll(scroller())
    act(() => { vi.advanceTimersByTime(500) })
    expect(onFrom).toHaveBeenLastCalledWith(undefined)
  })
})

describe('the row of months @SC-2481', () => {
  it('stands outside what scrolls sideways, so the page can hold it at the top, and goes with the chart', () => {
    render(frame(<TimelineRow name="Table" />))
    const scroller = screen.getByTestId('timeline-scroller'), head = screen.getByTestId('timeline-header')
    expect(scroller.contains(head)).toBe(false)
    expect(head.className).toContain('sticky top-0')
    expect(head.scrollLeft).toBe(scroller.scrollLeft)
    scroller.scrollLeft += 3 * PX_PER_DAY.week
    fireEvent.scroll(scroller)
    expect(head.scrollLeft).toBe(scroller.scrollLeft)
  })
})

describe('a width that changes while it is open @SC-566 @SC-569', () => {
  /** A row as hq draws one: open or closed by itself, with something typed in it. */
  function Opens() {
    const [open, setOpen] = useState(false)
    useCovered('row', open ? { from: '2026-08-01', to: '2027-02-01' } : null)
    return (
      <>
        <TimelineRow
          name={<><TimelineOpener label="Subtasks of Table" open={open} onToggle={() => setOpen(!open)} /><input aria-label="Name" /></>}
          track={<TaskBar task={task({ start: '2026-10-12', due: '2026-10-14' })} onOpen={() => {}} />} end={shortDates(task({ start: '2026-10-12', due: '2026-10-14' }), TODAY).words}
        />
        {open && <TimelineRow depth={1} name="Under it" />}
      </>
    )
  }
  const dayAtLeft = () => dayAtScroll(chartView('week', { from: Date.parse('2026-08-01'), to: Date.parse('2027-02-01') + DAY_MS }, TODAY, viewport), screen.getByTestId('timeline-scroller').scrollLeft)

  it('keeps the day at the left edge, what is open and what is typed, by 300 px and down to rows without a chart', () => {
    render(frame(<Opens />))
    fireEvent.click(screen.getByRole('button', { name: 'Subtasks of Table' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'half a name' } })
    const scroller = screen.getByTestId('timeline-scroller')
    scroller.scrollLeft = scroller.scrollLeft + 10 * PX_PER_DAY.week
    fireEvent.scroll(scroller)
    const before = dayAtLeft()
    for (const width of [1100, 552, 1100, 390, 1100]) {
      widen(width)
      expect(screen.queryByText('Under it'), `${width}`).toBeTruthy()
      expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('half a name')
      if (width < CHART_FROM_PX) {
        expect([screen.queryByTestId('timeline-track'), screen.queryByRole('toolbar'), screen.queryByRole('separator')]).toEqual([null, null, null])
        expect(screen.getByText('12 Oct – 14 Oct')).toBeTruthy()
      } else {
        expect(dayAtLeft(), `${width}`).toBe(before)
        expect(screen.getByTestId('bar-a')).toBeTruthy()
      }
    }
  })
})

describe('a date in words, where there is no chart @SC-569', () => {
  it.each([
    [{ start: '2026-10-12', due: '2026-10-14' }, '12 Oct – 14 Oct', 'own'], [{ due: '2026-10-20' }, '20 Oct', 'own'], [{ start: '2026-10-20' }, 'From 20 Oct', 'own'], [{ due: '2026-10-05' }, 'Late · 5 Oct', 'late'],
    [{ beneath: { from: '2026-10-12', to: '2026-10-30' } }, '12 Oct – 30 Oct', 'beneath'], [{}, 'No date', 'beneath'],
  ] as const)('%o is %s', (dates, words, tone) => {
    expect(shortDates(task(dates), TODAY)).toEqual({ words, tone })
  })
})
