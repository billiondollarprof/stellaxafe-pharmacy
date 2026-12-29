/*
 * lib/find/barcode.ts: makes one barcode out of the many ways a scanner or a
 * camera can hand it over, so the same pack is always the same code.
 *
 * Why: request 305 ("scan"). The same pack can arrive as 12 numbers or 13
 * (with a 0 in front). A square code (2D) also carries the batch and the
 * expiry date, which change with each delivery, so only the product's own
 * number (its GTIN) is kept.
 *
 * Never: guess at a number that fails its own check digit.
 */

// The last number of a product code is worked out from the others, so one
// wrong number shows.
export function checksOut(digits: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(digits)) return false
  const numbers = [...digits].map(Number).reverse()
  const sum = numbers.slice(1).reduce((all, one, index) => all + one * (index % 2 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10 === numbers[0]
}

// 12 numbers, 13 with a 0 in front and 14 with 2 in front are one product.
function sameLength(digits: string): string {
  if (!checksOut(digits)) return digits
  if (digits.length === 12) return `0${digits}`
  if (digits.length === 14 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

// The code as it is kept, or null when it is not one the list can hold.
export function cleanCode(raw: string): string | null {
  // "]d2" is a scanner saying which kind of code it read. The other two are
  // the marks between the parts of a square code.
  const code = raw
    .trim()
    .replace(/^\][A-Za-z]\d/, '')
    .replace(/^[\u001d\u00e8]/, '')
  // (01) and 14 numbers: the product. What follows is the batch and the date.
  const product = /^(?:\(01\)|01)(\d{14})/.exec(code)
  if (product && checksOut(product[1])) return sameLength(product[1])
  const plain = sameLength(code)
  return /^[0-9A-Za-z-]{4,64}$/.test(plain) ? plain : null
}
