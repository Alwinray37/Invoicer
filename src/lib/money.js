import { sumMoney } from './totals'

export function money(amount, currency = 'USD') {
  const value = Number(amount || 0)
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value)
  } catch {
    return `${currency} ${value.toFixed(2)}` // imported jobs can hold any currency text
  }
}

/**
 * Adds up money that may be in different currencies, which can't be mixed.
 * Takes [amount, currency] pairs and returns one line of text per currency.
 */
export function totalLines(pairs, fallback = 'USD') {
  const byCurrency = new Map()
  for (const [amount, currency] of pairs) {
    if (amount) byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), amount])
  }
  if (byCurrency.size === 0) return [money(0, fallback)]
  return [...byCurrency].map(([currency, amounts]) => money(sumMoney(amounts), currency))
}

export const totalText = (pairs, fallback) => totalLines(pairs, fallback).join(' + ')

export const hoursText = hours => `${Number(hours)} ${Number(hours) === 1 ? 'hour' : 'hours'}`

/** What someone typed as money: "1,900.00" → 1900. Returns NaN for anything else. */
export function parseMoney(text) {
  const clean = String(text).trim().replace(/^\$/, '').replace(/,(?=\d{3}(\D|$))/g, '')
  return clean === '' ? NaN : Number(clean)
}
