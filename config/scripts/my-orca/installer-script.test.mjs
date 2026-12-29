import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const { rewriteInstallerScripts } = createRequire(import.meta.url)(
  '../../my-orca/installer-script.cjs'
)
const folder = resolve(import.meta.dirname, '../../nsis')
const official = Object.fromEntries(
  readdirSync(folder)
    .filter((name) => name.endsWith('.nsh'))
    .map((name) => [name, readFileSync(join(folder, name), 'utf8')])
)

describe('My Orca installer script', () => {
  it('leaves nothing that touches the official app', () => {
    const all = Object.values(rewriteInstallerScripts(official)).join('\n')
    const code = all.replace(/^\s*;.*$/gm, '')
    expect(code).toContain('$LOCALAPPDATA\\MyOrca')
    expect(code).toContain('\\resources\\my-orca-bin"')
    expect(code).not.toMatch(/LOCALAPPDATA\\Orca/)
    expect(code).not.toMatch(/taskkill[^\n]*\/IM "orca-terminal-daemon\.exe"/)
    expect(code).not.toMatch(/!insertmacro ORCA_REGISTER_DOCUMENT_\w+ "/)
  })

  it('fails the build when an official change no longer matches', () => {
    expect(() => rewriteInstallerScripts({ 'a.nsh': 'Nop\n' })).toThrow('no match for')
    expect(() =>
      rewriteInstallerScripts({ ...official, 'new.nsh': 'Delete "$LOCALAPPDATA\\Orca-old"\n' })
    ).toThrow('still names the official app')
  })
})
