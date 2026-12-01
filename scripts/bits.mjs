// Pull React Bits components (https://reactbits.dev) into src/renderer/src/bits.
//   node scripts/bits.mjs Aurora Orb SplitText
// Files land flat in bits/ with @ts-nocheck so vendored code doesn't fight our strict tsconfig.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/src/bits')
mkdirSync(out, { recursive: true })
const deps = new Set()
for (const name of process.argv.slice(2)) {
  const res = await fetch(`https://reactbits.dev/r/${name}-TS-CSS.json`)
  if (!res.ok) {
    console.error(`✗ ${name} (${res.status})`)
    continue
  }
  const item = await res.json()
  for (const f of item.files) {
    const file = f.path.split('/').pop()
    const body = /\.tsx?$/.test(file) ? `// @ts-nocheck — vendored from reactbits.dev (${name})\n${f.content}` : f.content
    writeFileSync(join(out, file), body)
  }
  for (const d of item.dependencies ?? []) deps.add(d)
  console.log(`✓ ${name}: ${item.files.map((f) => f.path.split('/').pop()).join(', ')}`)
}
if (deps.size) console.log(`deps: ${[...deps].join(' ')}`)
