export const defaultCostDigitMapping = ['E', 'L', 'T', 'B', 'H', 'P', 'X', 'Y', 'K', 'R']

export function encodeCostAmount(value: string | undefined, mapping = defaultCostDigitMapping): string {
  if (!value || !/^\d+(\.\d{1,2})?$/.test(value)) return ''
  const [whole, fraction] = value.split('.')
  const normalized = fraction ? `${whole}.${fraction.padEnd(2, '0')}` : whole
  const significant = normalized.endsWith('.00') ? normalized.slice(0, -3) : normalized
  return [...significant].map((char) => char === '.' ? '-' : /^\d$/.test(char) ? mapping[Number(char)] : char).join('')
}
