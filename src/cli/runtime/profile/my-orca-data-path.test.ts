import { join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { getPlatformUserDataPath } from './metadata'

vi.unmock('../../../shared/my-orca/identity')

it('looks for the running app only in the My Orca data folder', () => {
  const appData = resolve('/users/me/AppData/Roaming')
  vi.stubEnv('APPDATA', appData)
  expect(getPlatformUserDataPath('win32', resolve('/users/me'))).toBe(join(appData, 'my-orca'))
  vi.unstubAllEnvs()
})
