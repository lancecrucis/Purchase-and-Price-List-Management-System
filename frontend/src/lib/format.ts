export function formatMoney(value?: string | null) {
  if (value == null) return ''
  const [whole, fraction = '00'] = value.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `₱${grouped}.${fraction.padEnd(2, '0')}`
}

export function toCents(value: string) {
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2))
}

export function centsToDecimal(value: bigint) {
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`
}

export function sellingLineTotal(sellingPrice: string, quantity: number) {
  return centsToDecimal(toCents(sellingPrice) * BigInt(quantity))
}

export function formatManilaDate(value: string) {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
