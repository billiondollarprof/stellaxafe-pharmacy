/*
 * scripts/e2e-stock.mjs: uses Stock in for real, as the admin, with the app
 * and the throwaway database that scripts/e2e-signin.mjs has open.
 *
 * What it proves (request 374): two expiry dates go in as two lines and stay
 * after a refresh; Go back puts in nothing; Stock in shows what is left; a
 * medicine from the big list goes in; the alert days are kept.
 *
 * It needs "Made Up Tonic 100 ml", 20 a pack, on the list, and an empty store.
 *
 * Never: run on its own, or against a real site.
 */
export async function useStock({ page, app, step, shot }) {
  step('Admin A puts one medicine in the store with two expiry dates (request 374)')
  const inTwoYears = String(new Date().getFullYear() + 2)
  // One expiry date: the month, the year, then how many packs.
  async function enterDate(which, month, packs) {
    await page.locator(`#month-${which}`).click()
    await page.getByRole('option', { name: month }).click()
    await page.getByRole('group', { name: 'Year' }).last().getByText(inTwoYears).click()
    const came = page.getByRole('group', { name: 'How many packs came in' }).last()
    await came.getByRole('button', { name: packs, exact: true }).click()
  }
  await page.getByRole('button', { name: 'Made Up Tonic 1 strength' }).click()
  await page.getByRole('button', { name: 'Add Made Up Tonic 100 ml to store' }).click()
  await page.getByText('None', { exact: true }).waitFor()
  await enterDate(1, '06 Jun', '2')
  await page.getByRole('button', { name: 'Add another expiry date' }).click()
  await enterDate(2, '09 Sep', '1')
  await page.getByRole('button', { name: 'Check and confirm' }).click()
  await page.getByText('Coming in: 3 packs').waitFor()
  // Go back puts nothing in the store.
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.goto(`${app}/stock/`)
  await page.getByText('Nothing in the store yet.').waitFor()
  await page.goto(`${app}/medicines/`)
  await page.getByRole('button', { name: 'Made Up Tonic 1 strength' }).click()
  await page.getByRole('button', { name: 'Add Made Up Tonic 100 ml to store' }).click()
  await enterDate(1, '06 Jun', '2')
  await page.getByRole('button', { name: 'Add another expiry date' }).click()
  await enterDate(2, '09 Sep', '1')
  await page.getByRole('button', { name: 'Check and confirm' }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText('Made Up Tonic 100 ml: 3 packs added to the store.').waitFor()

  step('The store shows both dates after a refresh; Stock in shows what is left')
  await page.goto(`${app}/stock/`)
  await page.getByRole('tab', { name: 'In the store (1)' }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: /^Made Up Tonic 100 ml/ }).click()
  await page.getByText(`September ${inTwoYears}`).waitFor()
  await shot(page, 'stock')
  await page.goto(`${app}/stock/in/`)
  await page.getByRole('searchbox').fill('made up')
  await page.getByRole('button', { name: /^Made Up Tonic/ }).click()
  await page.getByText('3 packs', { exact: true }).waitFor()
  await shot(page, 'stock-in')

  step('A medicine from the big list goes in the store in one go')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('searchbox').fill('emzor paracetamol')
  await page
    .getByRole('button', { name: /^Emzor Paracetamol/i })
    .first()
    .click()
  await page.locator('#month-1').click()
  await page.getByRole('option', { name: '01 Jan' }).click()
  await page.getByRole('group', { name: 'Year' }).getByText(inTwoYears).click()
  await page
    .getByRole('group', { name: /came in$/ })
    .getByRole('button', { name: '5', exact: true })
    .click()
  await page.getByRole('button', { name: 'Check and confirm' }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText(/added to the store\.$/).waitFor()

  step('The admin changes the alert to 180 days; it stays after a refresh')
  await page.goto(`${app}/stock/?tab=expiry`)
  await page.getByRole('button', { name: '180', exact: true }).click()
  await page.locator('button[aria-pressed="true"]', { hasText: '180' }).waitFor()
  await page.reload()
  await page.locator('button[aria-pressed="true"]', { hasText: '180' }).waitFor()
}
