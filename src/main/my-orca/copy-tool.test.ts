import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const load = createRequire(import.meta.url)
const { removeFolder } = load('../../../config/my-orca/copy-tool/folders.cjs')
const { pathRewriter } = load('../../../config/my-orca/copy-tool/saved-paths.cjs')

const side = (data: string, home: string) => ({
  data: `C:\\Users\\a b\\AppData\\Roaming\\${data}`,
  home: `C:\\Users\\a b\\${home}`
})
const paths = pathRewriter(side('orca', '.orca'), side('my-orca', '.my-orca'))

describe('copying between the two apps', () => {
  it.each([
    ['C:\\Users\\a b\\.orca\\bots\\x', 'C:\\Users\\a b\\.my-orca\\bots\\x'],
    ['c:/users/a b/AppData/Roaming/orca/y', 'c:/users/a b/AppData/Roaming/my-orca/y'],
    ['file:///C:/Users/a b/.orca/z', 'file:///C:/Users/a b/.my-orca/z'],
    ['/C:/Users/a b/.orca/SOUL.md', '/C:/Users/a b/.my-orca/SOUL.md'],
    ['C:\\Users\\a b\\orca\\workspaces\\q', 'C:\\Users\\a b\\orca\\workspaces\\q'],
    ['C:\\Users\\a b\\.orca-old\\q', 'C:\\Users\\a b\\.orca-old\\q'],
    ['I looked in C:\\Users\\a b\\.orca\\x', 'I looked in C:\\Users\\a b\\.orca\\x']
  ])('moves a saved path and nothing else: %s', (before, after) => {
    expect(paths.wholePath(before)).toBe(after)
  })

  it('clears a prepared copy without emptying the folders its links point to', async () => {
    const root = mkdtempSync(join(tmpdir(), 'copy-tool-'))
    mkdirSync(join(root, 'skills'))
    writeFileSync(join(root, 'skills', 'SKILL.md'), 'mine')
    mkdirSync(join(root, 'copy'))
    symlinkSync(join(root, 'skills'), join(root, 'copy', 'skills'), 'junction')
    writeFileSync(join(root, 'copy', 'read-only'), '', { mode: 0o444 })

    await removeFolder(join(root, 'copy'))

    expect(existsSync(join(root, 'copy'))).toBe(false)
    expect(readFileSync(join(root, 'skills', 'SKILL.md'), 'utf8')).toBe('mine')
    await removeFolder(root)
  })
})
