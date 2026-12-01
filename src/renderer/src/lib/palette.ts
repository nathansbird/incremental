// Categorical slots, stepped for a near-black surface. Validated as an ordered
// set (adjacent CVD ΔE ≥ 10, normal-vision ΔE ≥ 21). A project keeps its slot
// for life, so its color never shifts when others are added or archived.
export const SLOTS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']

export const slotColor = (slot: number): string => SLOTS[((slot % SLOTS.length) + SLOTS.length) % SLOTS.length]

export const nextSlot = (used: number[]): number => {
  for (let i = 0; i < SLOTS.length; i++) if (!used.includes(i)) return i
  return used.length % SLOTS.length
}

/** Prism spectrum used for ornament (never for data identity). */
export const SPECTRUM = 'linear-gradient(90deg, #ff4d6d, #ff9f43, #ffd84d, #5dfc9a, #4dd8ff, #6d7cff, #c86dff)'
