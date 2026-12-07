import { expect, test } from '@playwright/test'

test('signed-out visitors can register or sign in and cannot open private APIs', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /tutorial|guest/i }),
  ).toHaveCount(0)
  expect((await page.request.get('/api/workspace')).status()).toBe(401)
  expect((await page.request.get('/api/brainstorm')).status()).toBe(401)
  await page.getByRole('link', { name: 'Create an account' }).click()
  await expect(
    page.getByRole('heading', { name: 'Create your workspace' }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible()
  await page
    .getByRole('link', { name: 'Already have an account? Sign in' })
    .click()
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeVisible()
})
