import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const password = 'browser-test-password'
const mailpit = process.env.MAILPIT_URL || 'http://127.0.0.1:8025'

async function start(page) {
  const email = `test-${crypto.randomUUID()}@example.test`
  await page.goto('/')
  await page.getByRole('link', { name: 'Create an account' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Test Member')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click()
  await expect(page.getByRole('status')).toContainText('check your email')
  let message
  await expect
    .poll(async () => {
      const inbox = await (await fetch(mailpit + '/api/v1/messages')).json()
      message = inbox.messages.find(
        (item) =>
          item.Subject === 'Verify your Papertrail account' &&
          item.To.some((to) => to.Address === email),
      )
      return Boolean(message)
    })
    .toBe(true)
  const mail = await (
    await fetch(mailpit + '/api/v1/message/' + message.ID)
  ).json()
  const token = mail.Text.match(/[?&]verify=([a-f0-9-]+)/)[1]
  await page.goto('/?verify=' + token)
  await page.getByRole('button', { name: 'Verify email', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Email verified')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Quick Note' })).toBeVisible()
  await page.evaluate(async () => {
    const { token } = await (await fetch('/api/account/csrf')).json()
    const send = async (path, method, data) => {
      const response = await fetch('/api' + path, {
        method,
        headers: { 'X-CSRF-TOKEN': token, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!response.ok) throw new Error('Could not seed ' + path)
      return (await response.text()) || '{}'
    }
    await send('/categories', 'POST', { name: 'Personal' })
    await send('/categories', 'POST', { name: 'Studio' })
    for (const note of [
      { title: 'Weekend reset', body: 'Clear the desk.' },
      {
        title: 'Market day',
        body: 'Weekly groceries.',
        layout: 'SHOPPING',
        details: [{ text: 'Oat milk' }],
      },
    ]) {
      const created = JSON.parse(await send('/notes', 'POST', note))
      await send('/notes/' + created.id, 'PATCH', { pinned: true })
    }
  })
  await page.reload()
  await expect(
    page.getByRole('button', { name: /Weekend reset/ }),
  ).toBeVisible()
}

test('quick capture stays on Home, then moves from Inbox into a category', async ({
  page,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await start(page)
  await page.getByLabel('Quick note text').fill('Pick up a parcel')
  await page.getByLabel('Quick note text').press('Control+Enter')
  await expect(page.getByRole('status')).toHaveText('Saved to Inbox.')
  await expect(
    page.getByRole('button', { name: 'Pick up a parcel', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: /^Inbox/ })
    .click()
  await page
    .getByLabel('Move Pick up a parcel to category')
    .selectOption({ label: 'Personal' })
  await expect(page.getByRole('status')).toHaveText('Note organized.')
  await expect(
    page.getByLabel('Move Pick up a parcel to category'),
  ).toHaveCount(0)
  await page.getByRole("button", { name: "Notebooks", exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Notebooks', exact: true })).toBeVisible()
  await expect(page.getByLabel('Quick note text')).toHaveCount(0)
  await page.locator('#desk-notebooks').getByRole('button', { name: /^Personal/ }).click()
  await expect(
    page.getByRole('button', { name: /Pick up a parcel/ }),
  ).toBeVisible()
  await page.getByLabel('Search notes').fill('parcel')
  await expect(
    page.getByRole('heading', { name: 'Search results' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Pick up a parcel/ }),
  ).toBeVisible()
  await page.getByLabel('Clear search').click()
  await page.getByRole('button', { name: 'New note', exact: true }).click()
  const title = page.getByLabel('Note title')
  const body = page.getByLabel('Note text')
  await expect(title).toBeFocused()
  await title.fill('Notebook test')
  await title.press('Enter')
  await expect(body).toBeFocused()
  await body.fill('First line of my note.')
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect(
    page.getByRole('button', { name: 'Exit focus mode' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await body.press('Control+s')
  await expect(page.getByRole('status')).toContainText('Note saved')
  await page.getByLabel('Search notes').fill('Notebook test')
  await expect(
    page.getByRole('button', { name: /Notebook test/ }),
  ).toBeVisible()
  await page.getByLabel('Clear search').click()
  await page.getByRole('button', { name: 'Open board', exact: true }).click()
  const grip = page.getByRole('button', {
    name: 'Move Notebook test',
    exact: true,
  })
  await expect(grip).toBeVisible()
  const moved = page.waitForResponse(
    (response) =>
      response.url().includes('/positions/') &&
      response.request().method() === 'PUT',
  )
  await grip.press('ArrowRight')
  expect((await moved).ok()).toBe(true)
  await page.getByLabel('Notebook to link').selectOption({ label: 'Studio' })
  await page.getByRole('button', { name: 'Link notebook', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Unlink Studio' }),
  ).toBeVisible()
  await page.getByLabel('Choose screenshot').setInputFiles({
    name: 'Reference.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await expect(page.getByRole('img', { name: 'Reference.png' })).toBeVisible()
  await page.reload()
  await page.locator('#desk-notebooks').getByRole('button', { name: /^Personal/ }).click()
  await page.getByRole('button', { name: 'Open board', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Unlink Studio' }),
  ).toBeVisible()
  await expect(page.getByRole('img', { name: 'Reference.png' })).toBeVisible()
  await page.getByRole('button',{name:'Help',exact:true}).click()
  await page.getByLabel('Search help').fill('brainstorm')
  await expect(page.getByText('Add boxes', {exact:false})).toBeVisible()
  await page.getByLabel('Search help').fill('export')
  await expect(page.getByText('Choose Export notes', {exact:false})).toBeVisible()
  await page.getByRole('button',{name:'Close dialog'}).click()
  await page.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Scratchpad',exact:true}).click()
  await page.getByRole('button',{name:'Export notes',exact:true}).click()
  await expect(page.getByRole('dialog',{name:'Export notes'})).toBeVisible()
  await page.getByRole('button',{name:'Close dialog'}).click()
  expect(errors).toEqual([])
})

test('a member can create and complete a task', async ({ page }) => {
  await start(page)
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Daily Quest', exact: true })
    .click()
  await page.getByRole('button', { name: 'New task' }).click()
  await page.getByLabel('Task name').fill('Water the plants')
  await page.getByRole('button', { name: 'Save task' }).click()
  await page.getByRole('button', { name: 'Scratchpad' }).click()
  await expect(page.getByRole('progressbar')).toHaveText('0/1')
  await page.getByRole('checkbox', { name: 'Water the plants' }).click()
  await expect(page.getByRole('progressbar')).toHaveText('1/1')
  await page.getByRole('button', { name: 'Daily Quest', exact: true }).click()
  await expect(page.getByLabel('Complete Water the plants')).toBeChecked()
  await page.getByRole('button', { name: 'Upcoming tasks', exact: true }).click()
  await page.getByRole('button', { name: 'New task' }).click()
  await page.getByLabel('Task name').fill('Later: water the plants')
  await page.getByLabel('Due date').fill('2099-01-01')
  await page.getByRole('button', { name: 'Save task' }).click()
  await expect(page.getByRole('button', { name: 'Later: water the plants', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Daily Quest', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Later: water the plants', exact: true })).toHaveCount(0)
  const brainstorm = async () => {
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('button', { name: 'Brainstorm', exact: true })
      .click()
  }
  await brainstorm()
  await page.getByRole('button', { name: 'Add box' }).click()
  await page.getByLabel('Box text').fill('Start here')
  await page.getByRole('button', { name: 'Add box' }).click()
  await page.getByLabel('Box text').fill('Review idea')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await page.getByRole('button', { name: 'Start here', exact: true }).click()
  await page.getByRole('button', { name: 'Review idea', exact: true }).click()
  await page.getByRole('button', { name: 'Doodle', exact: true }).click()
  const rect = await page.locator('.brain-surface').boundingBox()
  await page.mouse.move(rect.x + 40, rect.y + 180)
  await page.mouse.down()
  await page.mouse.move(rect.x + 150, rect.y + 230, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Undo stroke' })).toBeEnabled()
  const exportImage = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export PNG' }).click()
  const image = await exportImage
  expect(image.suggestedFilename()).toBe('papertrail-brainstorm.png')
  expect((await readFile(await image.path())).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await page.getByRole('button', { name: 'Turn into note' }).click()
  const draft = page.getByRole('dialog')
  await expect(draft.getByLabel('Note title')).toHaveValue('Brainstorm')
  await expect(draft.locator('textarea')).toHaveValue(/Start here[\s\S]*Review idea[\s\S]*1 → 2/)
  await draft.getByRole('button', { name: 'Save note', exact: true }).click()
  await expect(draft).toBeHidden()
  await expect(page.getByText('Note saved.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save board' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Board saved' })).toHaveText('Board saved')
  await page.reload()
  await brainstorm()
  await expect(page.getByRole('button', { name: 'Undo stroke' })).toBeEnabled()
  await page.getByRole('button', { name: 'Start here', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Remove connected arrows' }),
  ).toBeVisible()
})

test('shopping list merged into an existing note retains its previous version', async ({
  page,
}) => {
  await start(page)
  await page.getByRole('button', { name: 'New note', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Note layout').selectOption('SHOPPING')
  await dialog.getByLabel('Note title').fill('Market day')
  await dialog.getByRole('button', { name: 'Add item' }).click()
  await dialog.getByLabel('Item', { exact: true }).fill('Honey')
  await dialog.getByRole('button', { name: 'Review merge' }).click()
  await dialog.getByRole('button', { name: 'Apply merge' }).click()
  await expect(page.getByRole('status')).toContainText('Lists combined')
  await page.getByRole('button', { name: /Market day/ }).click()
  await expect(dialog.getByLabel('Item', { exact: true }).last()).toHaveValue(
    'Honey',
  )
  await dialog.getByRole('button', { name: 'History' }).click()
  await expect(dialog.getByText(/Version 2 · Market day/)).toBeVisible()
})

test('Excel export downloads and mobile Quick Note stays above the fold in dark mode', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await page.getByRole('button', { name: 'Toggle light or dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(
    (await page.getByLabel('Quick note text').boundingBox()).y,
  ).toBeLessThan(320)
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'All notes', exact: true })
    .click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByLabel('Format').selectOption('xlsx')
  const download = page.waitForEvent('download')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Export', exact: true })
    .click()
  expect((await download).suggestedFilename()).toBe('papertrail-notes.xlsx')
})

test('a private note disappears from search and can be reopened with the PIN', async ({
  page,
}) => {
  await start(page)
  await page.getByRole('button', { name: /Weekend reset/ }).click()
  await page.getByText('More actions', { exact: true }).click()
  await page.getByRole('button', { name: 'Lock note', exact: true }).click()
  await page.getByLabel('Account password').fill(password)
  await page.getByLabel('PIN', { exact: true }).fill('382795')
  await page.getByRole('button', { name: 'Save PIN', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Remove lock', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Lock private notes now' }).click()
  await page.getByLabel('Search notes').fill('Weekend reset')
  await expect(
    page.getByRole('heading', { name: 'No matching notes' }),
  ).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'All notes' })
    .click()
  await page.getByRole('button', { name: /Locked note/ }).click()
  await page.getByLabel('PIN', { exact: true }).fill('382795')
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByLabel('Note title')).toHaveValue('Weekend reset')
})

test('one-note PDF print includes the selected note and no other notes', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      window.didPrint = true
    }
  })
  await start(page)
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'All notes' })
    .click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page
    .getByRole('combobox', { name: 'Notes', exact: true })
    .selectOption({ label: 'Weekend reset' })
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Export', exact: true })
    .click()
  await expect.poll(() => page.evaluate(() => window.didPrint)).toBe(true)
  await expect(page.locator('.print-area')).toContainText('Weekend reset')
  await expect(page.locator('.print-area')).not.toContainText('Market day')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('combobox', { name: 'Notes', exact: true }).selectOption({label:'Weekend reset'})
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption('download-pdf')
  const saving=page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button',{name:'Export',exact:true}).click()
  const pdf=await saving
  expect(pdf.suggestedFilename()).toBe('papertrail-notes.pdf')
  const bytes=await readFile(await pdf.path())
  expect(bytes.subarray(0,5).toString()).toBe('%PDF-')

})
