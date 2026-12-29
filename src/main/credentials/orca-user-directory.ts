import { mkdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { MY_ORCA_HOME_FOLDER } from '#shared/my-orca/identity'

export function orcaUserDir(): string {
  return join(homedir(), MY_ORCA_HOME_FOLDER)
}

export async function ensureOrcaUserDir(): Promise<void> {
  const dir = orcaUserDir()
  try {
    await stat(dir)
  } catch {
    await mkdir(dir, { recursive: true })
  }
}
