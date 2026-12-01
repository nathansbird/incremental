export const dateKey = (d = new Date()): string => d.toLocaleDateString('en-CA')

export const parseKey = (k: string): Date => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const longDate = (k: string): string =>
  parseKey(k).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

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
