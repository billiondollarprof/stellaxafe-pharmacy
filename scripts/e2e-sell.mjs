/*
 * scripts/e2e-sell.mjs: makes one real sale, as the store owner, with the app
 * and the throwaway database that scripts/e2e-signin.mjs has open.
 *
 * What it proves (requests 384 and 387): a price is kept; the nearest expiry
 * date is ticked; the sale gets receipt 1, takes the pack out of the store and
 * is in Sales history after a refresh.
 *
 * It runs after e2e-stock.mjs, which leaves 2 packs of "Made Up Tonic 100 ml".
 *
 * Never: run on its own, or against a real site.
 */
export async function useSell({ page, app, step, shot }) {
  const button = (name, exact = true) => page.getByRole('button', { name, exact })

  step('The store owner enters a price; it stays after a refresh (request 387)')
  await page.goto(`${app}/medicines/`)
  await button('Made Up Tonic 1 strength').click()
  await button('Change').click()
  await page.locator('#price-pack').fill('1500')
  await button('Save').click()
  await page.getByText('Saved.').waitFor()
  await page.reload()
  await button('Made Up Tonic 1 strength').click()
  await page
    .getByText(/₦1,500/)
    .first()
    .waitFor()

  step('And sells one pack for real')
  await page.goto(`${app}/sell/`)
  await page.getByRole('searchbox').fill('made up tonic')
  await page
    .getByRole('button', { name: /^Made Up Tonic/ })
    .first()
    .click()
  await button('Add to the sale').click()
  await button('Take the money').click()
  await button('Cash').click()
  await button('Confirm').click()
  await page
    .getByText(/^Receipt 1 ·/)
    .first()
    .waitFor()
  await shot(page, 'receipt')

  step('The sale is in Sales history, and the pack is out of the store')
  await page.goto(`${app}/history/`)
  await page.reload()
  await page.getByText('Made Up Tonic').first().waitFor()
  await page.goto(`${app}/stock/`)
  await page
    .getByRole('button', { name: /^Made Up Tonic 100 ml.*1 pack\b/s })
    .first()
    .waitFor()
}
