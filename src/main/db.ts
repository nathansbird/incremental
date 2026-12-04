import { RowStore } from '../shared/store'
import { diff, snapshot, type Snapshot } from '../shared/rows'
import type { Data, Loaded } from '../shared/types'

let store: RowStore | null = null
let rev = 0
let saved = 0
/** What each revision of the renderer's document looked like, so a save diffs against what it grew from. */
const bases = new Map<number, Snapshot>()

export function open(path: string): RowStore {
  store = new RowStore(path)
  return store
}

export function get(): RowStore {
  if (!store) throw new Error('The local store is not open.')
  return store
}

export function load(): Loaded {
  const data = get().load()
  bases.set(++rev, snapshot(data))
  for (const r of bases.keys()) if (bases.size > 8 && r !== saved && r !== rev) bases.delete(r)
  return { data, rev }
}

/** Writes the fields that changed since revision `r`, which is all this renderer has seen. */
export function save(data: Data, r: number): boolean {
  const base = bases.get(r)
  if (!base) throw new Error('This window is out of date. Reload it to keep editing.')
  const next = snapshot(data)
  const { changed } = get().write(diff(base, next))
  bases.set(r, next)
  saved = r
  for (const k of bases.keys()) if (k < r) bases.delete(k)
  return changed > 0
}

export function close() {
  store?.close()
  store = null
}
