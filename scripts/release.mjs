// Builds, signs and notarizes both macOS DMGs, tags the version in package.json, and uploads them to a draft GitHub release.
//   npm run release              do it
//   npm run release -- --check   run the preflight checks only
//   npm run release -- --rebuild force a fresh build even when release/ already holds DMGs for this version
// Notarization uses a notarytool keychain profile, named by APPLE_KEYCHAIN_PROFILE (default "incremental").
// Create it once with: xcrun notarytool store-credentials incremental
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { version, productName } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const tag = version
const profile = process.env.APPLE_KEYCHAIN_PROFILE || 'incremental'
const checkOnly = process.argv.includes('--check')
const rebuild = process.argv.includes('--rebuild')

const dmgs = [`${productName}-${version}-arm64.dmg`, `${productName}-${version}.dmg`].map((f) => join(root, 'release', f))
const apps = ['mac-arm64', 'mac'].map((d) => join(root, 'release', d, `${productName}.app`))
const stamp = join(root, 'release', 'build.json')

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts })
const read = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const ok = (cmd, args) => {
  try {
    read(cmd, args)
    return true
  } catch {
    return false
  }
}
const step = (s) => console.log(`\n== ${s}`)
function fail(msg) {
  console.error(`\nrelease: ${msg}`)
  process.exit(1)
}

step(`Preflight for ${tag}`)
if (process.platform !== 'darwin') fail('Run this on a Mac.')
if (read('git', ['branch', '--show-current']) !== 'main') fail('Check out main first.')
if (read('git', ['status', '--porcelain'])) fail('The working tree has uncommitted changes. Commit or set them aside first.')
run('git', ['fetch', '--quiet', 'origin', 'main'])
const head = read('git', ['rev-parse', 'HEAD'])
if (head !== read('git', ['rev-parse', 'origin/main'])) fail('main is not in sync with origin/main. Push or pull first.')
if (read('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`])) fail(`Tag ${tag} is already on GitHub. Bump the version in package.json.`)
const localTag = ok('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`]) ? read('git', ['rev-parse', `refs/tags/${tag}^{commit}`]) : null
if (localTag && localTag !== head) fail(`A local tag ${tag} points at another commit. Delete it with: git tag -d ${tag}`)
if (!ok('gh', ['auth', 'status'])) fail('gh is not signed in. Run: gh auth login')
if (ok('gh', ['release', 'view', tag])) fail(`A GitHub release for ${tag} already exists.`)
if (!read('security', ['find-identity', '-v', '-p', 'codesigning']).includes('Developer ID Application'))
  fail('No "Developer ID Application" certificate in the keychain.')
if (!ok('xcrun', ['notarytool', 'history', '--keychain-profile', profile]))
  fail(`Notarization profile "${profile}" is missing or its credentials don't work. Create it with: xcrun notarytool store-credentials ${profile}`)
console.log(`ok: ${head.slice(0, 7)} on main, signing identity found, notary profile "${profile}" works`)
if (checkOnly) process.exit(0)

const reuse = !rebuild && [...apps, ...dmgs].every(existsSync)
if (reuse) {
  step(`Reuse the existing ${version} build`)
  const built = existsSync(stamp) ? JSON.parse(readFileSync(stamp, 'utf8')) : null
  if (!built) console.log('warning: no build stamp, so the commit these DMGs came from is unknown.')
  else if (built.version !== version || built.commit !== head)
    console.log(`warning: these DMGs were built from ${built.commit.slice(0, 7)} (v${built.version}), not HEAD ${head.slice(0, 7)}.`)
  console.log('Pass --rebuild to build from scratch.')
} else {
  step('Typecheck and build')
  run('npm', ['run', 'typecheck'])
  run('npx', ['electron-vite', 'build'])

  step('Package, sign and notarize the apps')
  run('npx', ['electron-builder', '--mac', '--publish', 'never'], { env: { ...process.env, APPLE_KEYCHAIN_PROFILE: profile } })
  for (const f of [...apps, ...dmgs]) if (!existsSync(f)) fail(`Expected ${f} after packaging.`)
  writeFileSync(stamp, JSON.stringify({ version, commit: head }, null, 2) + '\n')
}

step('Notarize and staple the DMGs')
for (const dmg of dmgs) {
  if (ok('xcrun', ['stapler', 'validate', dmg])) {
    console.log(`already stapled: ${dmg}`)
    continue
  }
  console.log(`submitting ${dmg}`)
  let raw
  try {
    raw = read('xcrun', ['notarytool', 'submit', dmg, '--keychain-profile', profile, '--wait', '--output-format', 'json'])
  } catch (err) {
    raw = String(err.stdout ?? '')
    if (!raw.trim()) fail(`notarytool submit failed for ${dmg}:\n${err.stderr ?? err.message}`)
  }
  const out = JSON.parse(raw)
  if (out.status !== 'Accepted') {
    if (out.id) run('xcrun', ['notarytool', 'log', out.id, '--keychain-profile', profile])
    fail(`Notarization of ${dmg} came back ${out.status}.`)
  }
  run('xcrun', ['stapler', 'staple', dmg])
}

step('Verify with Gatekeeper')
for (const app of apps) run('spctl', ['--assess', '-vv', '--type', 'execute', app])
for (const dmg of dmgs) {
  run('spctl', ['--assess', '-vv', '--type', 'open', '--context', 'context:primary-signature', dmg])
  run('xcrun', ['stapler', 'validate', dmg])
}

step(`Tag ${tag}`)
if (!localTag) run('git', ['tag', '-a', tag, '-m', `${productName} ${version}`])
run('git', ['push', 'origin', `refs/tags/${tag}`])

step('Draft the GitHub release')
run('gh', ['release', 'create', tag, ...dmgs, '--draft', '--verify-tag', '--generate-notes', '--title', `${productName} v${version}`])
console.log(`\nDraft ready: ${read('gh', ['release', 'view', tag, '--json', 'url', '--jq', '.url'])}`)
console.log('Edit the notes and publish it on GitHub.')
