export const nextSlot = (used: number[]): number => {
  let i = 0
  while (used.includes(i)) i++
  return i
}

/** Spectrum used for ornament (never for data identity). */
export const SPECTRUM = 'linear-gradient(90deg, #ff4d6d, #ff9f43, #ffd84d, #5dfc9a, #4dd8ff, #6d7cff, #c86dff)'
