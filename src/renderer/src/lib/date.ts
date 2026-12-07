export const dateKey = (d = new Date()): string => d.toLocaleDateString('en-CA')

export const parseKey = (k: string): Date => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const longDate = (k: string): string =>
  parseKey(k).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

const ordinal = (n: number): string => {
  const v = n % 100
  return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] ?? ['th', 'st', 'nd', 'rd'][v] ?? 'th')
}

/** "Friday, December 4th" */
export const ordinalDate = (k: string): string => {
  const d = parseKey(k)
  return `${weekday(k)}, ${d.toLocaleDateString(undefined, { month: 'long' })} ${ordinal(d.getDate())}`
}

export const shortDate = (k: string): string =>
  parseKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const weekday = (k: string): string => parseKey(k).toLocaleDateString(undefined, { weekday: 'long' })

export const daysBetween = (a: string, b: string): number =>
  Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86_400_000)

/** "yesterday", "Friday", "Mar 3" */
export const relativeLabel = (k: string, today: string): string => {
  const n = daysBetween(k, today)
  if (n === 1) return 'Yesterday'
  if (n < 7) return weekday(k)
  return shortDate(k)
}
