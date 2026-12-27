import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER } from './fixtures/auth'
import { at } from './fixtures/address'
import { memberProjectKey } from './fixtures/memberProject'

// Mobile, medium and desktop shell layout, and the open conversation at every width. SC-219's canary needs no sign-in; the rest sign in as the seeded
// e2e admin (see e2e/README.md).

test.describe('mobile 375px — no horizontal overflow @SC-219', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('unauthenticated app root at 375px has no horizontal scroll', async ({ page }) => {
    await page.goto('/')
    // The auth guard redirects visitors to /login (or /invite on first-admin bootstrap);
    // either is fine, only the layout matters.
    await page.waitForURL(/\/(login|invite)/)
    const overflow = await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth + 1)
    expect(overflow).toBe(true)
  })

  test('the signed-in shell at 375px has no horizontal scroll', async ({ page }) => {
    await signIn(page, ADMIN)
    for (const path of ['/', '/projects', '/tasks']) {
      await page.goto(path)
      await expect(page.getByTestId('mobile-header')).toBeVisible()
      const fits = await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth + 1)
      expect(fits, `${path} overflows`).toBe(true)
    }
  })
})

test.describe('mobile 375px — the phone shell @SC-221 @SC-223', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test.beforeEach(async ({ page }) => {
    await signIn(page, ADMIN)
    await page.goto('/')
  })

  test('☰ opens the one drawer: a place with a panel opens it as the second layer with ‹ back, and choosing in it closes the drawer (L14, L17) @SC-2369', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(page.getByTestId('screen-bar')).toBeHidden()
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(nav).toBeVisible()
    const projects = nav.getByRole('button', { name: 'Projects' })
    expect((await projects.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await projects.click()
    const layer = nav.getByRole('navigation', { name: 'Projects menu' })
    await expect(layer).toHaveAttribute('data-mode', 'drawer')
    await expect(layer.getByTestId('keep-open')).toHaveCount(0)
    await layer.getByRole('button', { name: 'Back to the menu' }).click()
    await expect(nav.getByRole('button', { name: 'Projects' })).toBeVisible()
    await nav.getByRole('button', { name: 'Projects' }).click()
    await layer.getByRole('link', { name: /^All projects/ }).click()
    await expect(page).toHaveURL(at('/projects'))
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
  })

  test('the system back gesture goes back one layer, then closes the drawer; closed, by any way, back leaves the page (L17b) @SC-2374', async ({ page }) => {
    // Eight page loads, each a few seconds on a loaded machine.
    test.slow()
    const nav = page.getByRole('navigation', { name: 'Main' })
    const backdrop = page.getByTestId('nav-drawer-backdrop')
    const opened = async () => {
      await page.getByRole('button', { name: 'Open menu' }).click()
      await expect(backdrop).toHaveCount(1)
    }
    // The page before is Tasks.
    await page.goto('/tasks')
    await page.goto('/')
    await opened()
    await nav.getByRole('button', { name: 'Projects' }).click()
    await expect(nav.getByRole('navigation', { name: 'Projects menu' })).toBeVisible()
    await page.goBack()
    await expect(nav.getByRole('navigation', { name: 'Projects menu' })).toHaveCount(0)
    await expect(nav.getByRole('button', { name: 'Projects' })).toBeVisible()
    await expect(page).toHaveURL(at('/'))
    await page.goBack()
    await expect(backdrop).toHaveCount(0)
    await expect(page).toHaveURL(at('/'))
    await page.goBack()
    await expect(page).toHaveURL(at('/tasks'))

    // Closed by ✕, by the dimmed page, by choosing the page already open or Chat, which opens over it: the page before is
    // one back away, and where the page was scrolled stays.
    for (const close of [
      () => nav.getByRole('button', { name: 'Close the menu' }).click(),
      () => backdrop.click({ position: { x: 360, y: 400 } }),
      () => nav.getByRole('link', { name: 'Home' }).click(),
      () => nav.getByRole('link', { name: 'Chat' }).click(),
    ]) {
      await page.goto('/')
      const scrolled = await page.evaluate(() => window.scrollY)
      await opened()
      await close()
      await expect(backdrop).toHaveCount(0)
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
      await page.goBack()
      await expect(page).toHaveURL(at('/tasks'))
    }

    // Closed by choosing a link: back returns to the page it was opened on, and the next back to the one before.
    await page.goto('/')
    await opened()
    await nav.getByRole('button', { name: 'Projects' }).click()
    await nav.getByRole('navigation', { name: 'Projects menu' }).getByRole('link', { name: /^All projects/ }).click()
    await expect(page).toHaveURL(at('/projects'))
    await page.goBack()
    await expect(page).toHaveURL(at('/'))
    await expect(backdrop).toHaveCount(0)
    await page.goBack()
    await expect(page).toHaveURL(at('/tasks'))
  })

  test('the keyboard stays in the open drawer, returns to the row that opened a layer, and to ☰ when it closes @SC-2374', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Main' })
    const inDrawer = () => nav.evaluate((el) => el.contains(document.activeElement))
    const menu = page.getByRole('button', { name: 'Open menu' })
    await menu.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(1)
    await expect.poll(inDrawer).toBe(true)
    // Round every control of the drawer and past its end. Past the last one a browser may stop on its own toolbar (the
    // page's body has focus then), but never on a control of the page behind.
    const outside: string[] = []
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(i < 30 ? 'Tab' : 'Shift+Tab')
      const at = await nav.evaluate((el) => {
        const a = document.activeElement
        return !a || a === document.body || el.contains(a) ? null : a.outerHTML.slice(0, 120)
      })
      if (at) outside.push(at)
    }
    expect(outside).toEqual([])
    for (const back of ['Escape', 'Back to the menu'] as const) {
      const row = nav.getByRole('button', { name: 'Boards' })
      await row.focus()
      await page.keyboard.press('Enter')
      await expect(nav.getByRole('navigation', { name: 'Boards menu' })).toBeVisible()
      if (back === 'Escape') await page.keyboard.press('Escape')
      else {
        await nav.getByRole('button', { name: back }).focus()
        await page.keyboard.press('Enter')
      }
      await expect(row).toBeFocused()
    }
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
    await expect(menu).toBeFocused()
  })

  test('Questions, Notifications and Runs are rows in the ☰ drawer, not the header, and open full-screen, closed from their own header', async ({ page }) => {
    const header = page.getByTestId('mobile-header')
    await expect(header.getByRole('button', { name: /^(Questions|Notifications|Runs)/ })).toHaveCount(0)
    for (const name of ['Questions', 'Notifications', 'Runs']) {
      await header.getByRole('button', { name: /^Open menu/ }).click()
      await page.getByRole('navigation', { name: 'Main' }).getByTestId('sidebar-foot').getByRole('button', { name: new RegExp(`^${name}`) }).click()
      const panel = page.getByTestId('shell-panel')
      await expect(panel).toHaveAttribute('aria-label', name)
      const box = await panel.boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(374)
      expect(box?.height).toBeGreaterThanOrEqual(811)
      // On a phone the panel's own header closes it: Questions' and Notifications' ‹ and their name, Runs' top bar its ‹ Back.
      await panel.getByRole('button', { name: new RegExp(`^(${name}|Back)$`) }).first().click()
      await expect(panel).toHaveCount(0)
    }
  })

  test('a project opens on Overview with ☰; its menu is the Projects row’s second layer, and choosing a section closes the drawer (L16) @SC-2371', async ({ page }) => {
    // A project the admin is in, named: the list's first card may be their own space, which is Spaces' and not a project's.
    const key = await memberProjectKey(page)
    await page.goto('/projects')
    await page.locator(`a[href="/projects/${key}"]`).first().click()
    await expect(page.getByTestId('project-overview')).toBeVisible()
    const header = page.getByTestId('mobile-header')
    // A project's section is a place of its own on the phone: ☰ opens the main drawer, ‹ Back is for sub-pages.
    await expect(header.getByRole('button', { name: /^Open menu/ })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Back' })).toHaveCount(0)
    await expect(header).toContainText('Overview')
    const fits = await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth + 1)
    expect(fits).toBe(true)
    // The ⋯'s last item opens the one drawer, from the left, straight on the project's menu; there is no right-hand drawer.
    await header.getByRole('button', { name: 'Actions for this screen' }).click()
    await page.getByRole('menuitem', { name: / menu ›$/ }).click()
    const nav = page.getByRole('navigation', { name: 'Main' })
    const drawer = nav.getByRole('navigation', { name: / menu$/ })
    // The drawer slides in from the left: its place is read once the slide has finished.
    await expect.poll(async () => (await nav.boundingBox())?.x ?? -1).toBe(0)
    expect((await nav.boundingBox())?.width ?? 0).toBeLessThanOrEqual(300)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const sections = drawer.getByRole('list', { name: /sections$/ })
    await expect(sections.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    await sections.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/tool=settings/)
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
    await expect(header).toContainText('Settings')
    // ☰, then the Projects row: the project's menu again, its name ▾ Find a project in place of the layer, never a third.
    await header.getByRole('button', { name: /^Open menu/ }).click()
    await nav.getByRole('button', { name: 'Projects' }).click()
    await drawer.getByRole('button', { name: /, find a project$/ }).click()
    await expect(nav.getByRole('group', { name: 'Find a project' })).toBeVisible()
    // A phone's rows have no pin: a project is pinned from its own page there.
    await expect(nav.getByRole('group', { name: 'Find a project' }).getByRole('button', { name: /^(Pin|Unpin) / })).toHaveCount(0)
    await expect(drawer).toHaveCount(0)
    await nav.getByRole('group', { name: 'Find a project' }).getByRole('link', { name: /^All projects/ }).click()
    await expect(page).toHaveURL(at('/projects'))
  })
})

test.describe('desktop 1280px — the shell layout @SC-224 @SC-225', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the rail is inline; Notifications and Runs are on the right rail and float from it; no top bar or hamburger', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav).toBeVisible()
    await expect(nav).toHaveCSS('position', 'static')
    await expect(nav.getByTestId('sidebar-foot')).toHaveCount(0)
    const right = page.getByRole('navigation', { name: 'You and your conversations' })
    await expect(page.getByTestId('screen-bar')).toBeVisible()
    await expect(page.getByTestId('mobile-header')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
    // A glance floats against the right rail, over the content, and both rails stay.
    await right.getByRole('button', { name: /^Runs/ }).click()
    const panel = await page.getByTestId('shell-panel').boundingBox()
    const rightBox = await right.boundingBox()
    expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual((rightBox?.x ?? 0) + 1)
    await expect(nav).toBeVisible()
    await expect(right).toBeVisible()
  })
})

// One model at every width (the desktop shell's §12): beside the work when wide, sliding over it when medium, full screen
// when narrow and opened from the top bar's chat icon. These need the seeded conversation (fixtures/seed-e2e-data.mjs).
const dockOf = (page: Page) => page.getByRole('complementary', { name: 'Conversation' })
const seeded = () => process.env.E2E_CONVERSATION_ID

test.describe('phone 375px — the conversation full screen, opened from the top bar', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('a conversation’s address opens it full screen; ⌄ folds it away, and the chat’s icon in the top bar opens it again on every screen @SC-1039', async ({ page }) => {
    const id = seeded()
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    await page.goto('/')
    await expect(page.getByTestId('dock-bar')).toHaveCount(0)
    await page.goto(`/chat/t/${id}`)
    await expect(page).toHaveURL(new RegExp(`/\\?c=${id}$`))
    const dock = dockOf(page)
    await expect(dock).toHaveAttribute('data-width', 'narrow')
    const box = await dock.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(374)
    await expect(dock.getByTestId('dock-header').getByRole('button', { name: /^Chat menu/ })).toBeVisible()
    await dock.getByRole('button', { name: 'Fold the chat away' }).click()
    await expect(page.getByRole('complementary', { name: 'Conversation', includeHidden: true })).toHaveClass(/(^|\s)hidden(\s|$)/)
    const chatIcon = page.getByTestId('mobile-header').getByTestId('dock-phone-button')
    await expect(chatIcon).toBeVisible()
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    // Folded away, Chat is not shown, so the address names no conversation.
    await expect(page).toHaveURL(at('/'))
    await expect(chatIcon).toBeVisible()
    const fits = await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth + 1)
    expect(fits).toBe(true)
    await chatIcon.click()
    await expect(dock).toHaveAttribute('data-position', 'docked')
    await expect(dock.getByTestId('conversation-header')).toBeVisible()
  })

  test('⋮ → New conversation shows the draft full screen, and Discard puts the conversation back @SC-1039', async ({ page }) => {
    const id = seeded()
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    // Where the old address leads: from there the page beneath changes once more, which closes a menu opened before it.
    await page.goto(`/?c=${id}`)
    const dock = dockOf(page)
    await dock.getByRole('button', { name: /^Chat menu/ }).click()
    await page.getByRole('dialog', { name: 'Chat' }).getByRole('button', { name: /^New conversation/ }).click()
    const draft = dock.getByTestId('dock-draft')
    await expect(draft).toBeVisible()
    expect((await draft.boundingBox())?.width).toBeGreaterThanOrEqual(374)
    await expect(draft.getByTestId('draft-where')).toContainText('Your space')
    await draft.getByRole('button', { name: 'Discard' }).click()
    await expect(draft).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/\\?c=${id}$`))
    await expect(dock.getByTestId('conversation-header')).toBeVisible()
    await expect(dock).toHaveAttribute('data-position', 'docked')
  })
})

test.describe('medium 1024px — the navigation as icons, the conversation sliding over', () => {
  test.use({ viewport: { width: 1024, height: 800 } })

  test('the panel slides over the page; the lit rail item and ⌘J leave only the rail and bring it back, and going somewhere hides it @SC-1038 @SC-1033', async ({ page }) => {
    const id = seeded()
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    await page.goto(`/space?c=${id}`)
    const nav = page.getByRole('navigation', { name: 'Main' })
    expect((await nav.boundingBox())?.width ?? 999).toBeLessThan(100)
    await expect(nav.getByRole('button', { name: /^(Collapse|Expand) navigation$/ })).toHaveCount(0)
    const dock = dockOf(page)
    await expect(dock).toHaveAttribute('data-width', 'medium')
    await expect(dock).toHaveCSS('position', 'fixed')
    await dock.getByTestId('dock-bar').getByRole('button', { name: /^Chat/ }).click()
    await expect(dock).toHaveAttribute('data-position', 'collapsed')
    await expect(dock.getByTestId('dock-bar')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+j')
    await expect(dock).toHaveAttribute('data-position', 'docked')
    await nav.getByRole('link', { name: /^Your tasks/ }).click()
    await expect(page).toHaveURL(at('/tasks'))
    await expect(dock).toHaveAttribute('data-position', 'collapsed')
  })
})

test.describe('resizing the window', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('keeps the same conversation and its unsent text, wide to medium to phone and back @SC-1040', async ({ page }) => {
    const id = seeded()
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    await page.goto(`/space?c=${id}`)
    const dock = dockOf(page)
    const box = dock.getByRole('textbox').last()
    await box.fill('half a thought')
    for (const [width, form] of [[1000, 'medium'], [375, 'narrow'], [1440, 'wide']] as const) {
      await page.setViewportSize({ width, height: 900 })
      await expect(dock).toHaveAttribute('data-width', form)
      await expect(box).toHaveText('half a thought')
    }
  })
})

test.describe('phone 390px — Manage organisation and /chat (polish round 2, R2.1)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the usual top bar; the one drawer lists the places, then Manage organisation’s sections, then you', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.goto('/admin/teams')
    const header = page.getByTestId('mobile-header')
    await expect(header.getByRole('button', { name: 'Open menu' })).toBeVisible()
    await header.getByRole('button', { name: 'Open menu' }).click()
    const drawer = page.getByRole('navigation', { name: 'Main' })
    const manage = drawer.getByRole('region', { name: 'Manage organisation' })
    await expect(manage.getByRole('link', { name: 'Teams' })).toHaveAttribute('aria-current', 'page')
    await expect(drawer.getByTestId('sidebar-foot')).toBeVisible()
    await manage.getByRole('link', { name: 'People and invitations' }).click()
    await expect(page).toHaveURL(at('/admin/people'))
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
  })

  test('/chat opens the list full screen over Home, and it stays', async ({ page }) => {
    await signIn(page, MEMBER)
    await page.goto('/chat')
    await expect(page).toHaveURL(at('/?full=list'))
    const dock = page.getByRole('complementary', { name: 'Conversation' })
    await expect(dock.getByTestId('dock-conversations')).toBeVisible()
    await page.waitForTimeout(4000)
    await expect(dock.getByTestId('dock-conversations')).toBeVisible()
    expect((await dock.boundingBox())?.width).toBeGreaterThanOrEqual(389)
  })
})
