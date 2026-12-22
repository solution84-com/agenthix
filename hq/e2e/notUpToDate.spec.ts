import { expect, test, type Page } from '@playwright/test'
import { ADMIN, signIn } from './fixtures/auth'

// "Not up to date" appears on a held page a minute after its refreshes start failing, and moves nothing (#229): the
// position and height of everything under the heading are the same before, with the line, and once it has gone.
const PAGES = [
  { title: 'Boards', address: '/boards', operation: 'get-board-views-across-projects' },
  { title: 'Workrooms', address: '/workrooms', operation: 'get-workrooms' },
  { title: 'Routines', address: '/routines', operation: 'get-routines-across-projects' },
]

/** Where every control and heading of the page is, and how tall the content is. */
const places = (page: Page) => page.getByRole('main').first().evaluate((main) => ({
  height: main.scrollHeight,
  at: [...main.querySelectorAll('a, button, input, select, h2, h3, li')].map((el) => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return [el.tagName, Math.round(x), Math.round(y), Math.round(width), Math.round(height)].join(' ')
  }),
}))

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  for (const { title, address, operation } of PAGES) {
    test(`${title} at ${width} px: nothing moves when the line comes or goes @SC-1930`, async ({ page }) => {
      // The page's own read answers the same each time, so what other specs add meanwhile moves nothing here.
      let failing = false
      let held: string | undefined
      await page.route(`**/operations/${operation}`, async (route) => {
        if (failing) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"no"}' })
        if (held === undefined) {
          const answer = await route.fetch()
          if (!answer.ok()) return route.fulfill({ response: answer })
          held = await answer.text()
        }
        return route.fulfill({ contentType: 'application/json', body: held })
      })
      await page.setViewportSize({ width, height })
      await page.clock.install()
      await signIn(page, ADMIN)
      await page.goto(address)
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
      await expect(page.getByText(/^(Loading|Reading)/)).toHaveCount(0)
      const before = await places(page)
      failing = true
      const line = page.getByTestId('heading-line').getByRole('status')
      await expect(async () => {
        await page.clock.runFor(30_000)
        await expect(line).toBeVisible({ timeout: 500 })
      }).toPass({ timeout: 60_000 })
      await expect(line.getByText(/read \d\d:\d\d/)).toBeVisible({ visible: width >= 640 })
      expect(await places(page)).toEqual(before)
      failing = false
      await line.getByRole('button', { name: 'Try again' }).click()
      await expect(line).toHaveCount(0)
      expect(await places(page)).toEqual(before)
    })
  }
}
