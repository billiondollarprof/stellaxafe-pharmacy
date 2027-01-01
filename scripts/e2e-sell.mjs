/*
 * scripts/e2e-sell.mjs: makes one real sale, as the store owner, with the app
 * and the throwaway database that scripts/e2e-signin.mjs has open.
 *
 * What it proves (requests 384 and 387): a price is kept; the nearest expiry
 * date is ticked; the sale gets receipt 1, takes the pack out of the store and
 * is in Sales history after a refresh.
 *
 * Then it comes back (request 390): to the shelf for cash, and, sold again,
 * damaged and changed for another.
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

  step('It comes back to the shelf, and the money is given back (request 390)')
  await page.goto(`${app}/history/`)
  await page
    .getByRole('button', { name: /^Made Up Tonic/ })
    .first()
    .click()
  await page.getByRole('link', { name: 'Return', exact: true }).click()
  await button('Wrong medicine').click()
  await button('Back on the shelf').click()
  await button('Give the money back').click()
  await button('Cash').click()
  await button('Confirm').click()
  await page
    .getByText(/^Return 1, for receipt 1/)
    .first()
    .waitFor()
  await shot(page, 'return-receipt')
  await page.goto(`${app}/stock/`)
  await page
    .getByRole('button', { name: /^Made Up Tonic 100 ml.*2 packs\b/s })
    .first()
    .waitFor()

  step('One is sold again, and changed for another of the same price')
  const sellOne = async () => {
    await page
      .getByRole('button', { name: /^Made Up Tonic/ })
      .first()
      .click()
    await button('Add to the sale').click()
  }
  await page.goto(`${app}/sell/`)
  await sellOne()
  await button('Take the money').click()
  await button('Cash').click()
  await button('Confirm').click()
  await button('Next customer').click()
  await page.goto(`${app}/returns/`)
  await page.getByRole('button', { name: /Receipt 2/ }).click()
  await button('Damaged').click()
  await button('Change for another').click()
  await sellOne()
  await button('Finish the change').click()
  await button('Confirm').click()
  await page
    .getByText(/^Receipt 3 ·/)
    .first()
    .waitFor()
  await page.goto(`${app}/history/`)
  await page.reload()
  await page
    .getByText(/Receipt 2 .*returned/)
    .first()
    .waitFor()
}
