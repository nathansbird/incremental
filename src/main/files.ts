import { app, safeStorage } from 'electron'
import { join } from 'node:path'
import { promises as fs, existsSync } from 'node:fs'

export const dir = () => app.getPath('userData')
export const file = (name: string) => join(dir(), name)

export async function atomicWrite(path: string, contents: string | Buffer) {
  await fs.mkdir(dir(), { recursive: true })
  const tmp = `${path}.tmp`
  await fs.writeFile(tmp, contents)
  await fs.rename(tmp, path)
}

export async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(path, 'utf8')) as T
  } catch {
    return null
  }
}

/** Secrets are encrypted with safeStorage, which on macOS uses a key held in the Keychain. */
export async function readSecret(path: string): Promise<string | null> {
  if (!existsSync(path)) return null
  try {
    const buf = await fs.readFile(path)
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
  } catch {
    return null
  }
}

export async function writeSecret(path: string, value: string | null) {
  if (!value) return fs.rm(path, { force: true })
  await atomicWrite(path, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(value) : Buffer.from(value))
}
