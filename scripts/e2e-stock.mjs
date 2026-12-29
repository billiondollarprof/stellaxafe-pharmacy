/*
 * scripts/e2e-stock.mjs: uses Receive stock for real, as the admin, with the app
 * and the throwaway database that scripts/e2e-signin.mjs has open.
 *
 * What it proves (request 374): two expiry dates go in as two lines and stay
 * after a refresh; Go back puts in nothing; Receive stock shows what is left; a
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
    await page.locator(`#year-${which}`).click()
    await page.getByRole('option', { name: inTwoYears }).click()
    await page.locator(`#many-${which}`).click()
    await page.getByRole('option', { name: packs, exact: true }).click()
  }
  await page.getByRole('button', { name: 'Made Up Tonic 1 strength' }).click()
  await page.getByRole('button', { name: 'Add Made Up Tonic 100 ml to store' }).click()
  await page.getByText('None left', { exact: true }).waitFor()
  await enterDate(1, '06 Jun', '2')
  await page.getByRole('button', { name: '+ Another expiry date' }).click()
  await enterDate(2, '09 Sep', '1')
  await page.getByRole('button', { name: 'Add to store' }).click()
  await page.getByText('Coming in: 3 packs').waitFor()
  // Go back puts nothing in the store.
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.goto(`${app}/stock/`)
  await page.getByText('Nothing in the store yet.').waitFor()
  await page.goto(`${app}/medicines/`)
  await page.getByRole('button', { name: 'Made Up Tonic 1 strength' }).click()
  await page.getByRole('button', { name: 'Add Made Up Tonic 100 ml to store' }).click()
  await enterDate(1, '06 Jun', '2')
  await page.getByRole('button', { name: '+ Another expiry date' }).click()
  await enterDate(2, '09 Sep', '1')
  await page.getByRole('button', { name: 'Add to store' }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText('Made Up Tonic 100 ml: 3 packs added to the store.').waitFor()

  step('The store shows both dates after a refresh; Receive stock shows what is left')
  await page.goto(`${app}/stock/`)
  await page.getByRole('tab', { name: 'In the store (1)' }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: /^Made Up Tonic 100 ml/ }).click()
  await page.getByText(`September ${inTwoYears}`).waitFor()
  await shot(page, 'stock')
  await page.goto(`${app}/stock/in/`)
  await page.getByRole('searchbox').fill('made up')
  await page.getByRole('button', { name: /^Made Up Tonic/ }).click()
  await page.getByText('3 packs left', { exact: true }).waitFor()
  await shot(page, 'stock-in')

  step('A medicine from the big list goes in the store in one go')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('searchbox').fill('emzor paracetamol')
  await page
    .getByRole('button', { name: /^Emzor Paracetamol\s*500 mg/i })
    .first()
    .click()
  // Its pack is 96. How many packs are in a carton is asked, once (request 380).
  await page.getByRole('button', { name: 'Cartons', exact: true }).click()
  await page
    .getByRole('group', { name: /are in 1 carton\?$/ })
    .getByRole('button', { name: '10', exact: true })
    .click()
  await enterDate(1, '01 Jan', '5')
  await page.getByText(/^5 cartons = 4,800 tablets, January/).waitFor()
  await page.getByRole('button', { name: 'Add to store' }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText(/added to the store\.$/).waitFor()

  step('The carton size is remembered: it is not asked a second time')
  await page.goto(`${app}/stock/in/`)
  await page.getByRole('searchbox').fill('emzor paracetamol')
  await page
    .getByRole('button', { name: /^Emzor Paracetamol\s*500 mg/i })
    .first()
    .click()
  await page.getByRole('button', { name: 'Cartons', exact: true }).click()
  await enterDate(1, '02 Feb', '1')
  await page.getByText(/^1 carton = 960 tablets, February/).waitFor()
  if (await page.getByText('in 1 carton?').count()) throw new Error('The carton was asked again')

  step('The admin counts the shelf: 1 pack is missing, and the record says who (request 374)')
  await page.goto(`${app}/stock/`)
  await page.getByRole('button', { name: /^Made Up Tonic 100 ml/ }).click()
  await page.getByRole('button', { name: 'Count or correct' }).click()
  await page.locator('#packs-0').click()
  await page.getByRole('option', { name: '1', exact: true }).click()
  await page.getByText('1 pack fewer', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Save the count' }).click()
  await page.getByRole('button', { name: 'Go back', exact: true }).click()
  await page.reload()
  await page.getByText('3 packs', { exact: true }).waitFor()
  await page.locator('#packs-0').click()
  await page.getByRole('option', { name: '1', exact: true }).click()
  await page.getByRole('button', { name: 'Save the count' }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByText('Made Up Tonic 100 ml: 2 packs in the store.').waitFor()
  await page.reload()
  await page
    .getByText(/Counted the shelf · Test Admin A/)
    .first()
    .waitFor()
  await page.getByText('2 packs', { exact: true }).waitFor()
  await shot(page, 'stock-count')

  step('The admin changes the alert to 180 days; it stays after a refresh')
  await page.goto(`${app}/stock/?tab=expiry`)
  await page.getByRole('button', { name: '180', exact: true }).click()
  await page.locator('button[aria-pressed="true"]', { hasText: '180' }).waitFor()
  await page.reload()
  await page.locator('button[aria-pressed="true"]', { hasText: '180' }).waitFor()
}
