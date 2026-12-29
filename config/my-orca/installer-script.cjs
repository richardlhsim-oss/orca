const { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

/** [pattern, replacement]. Each one must match, so an official rewrite of these lines fails the build. */
const REWRITES = [
  [/\$LOCALAPPDATA\\Orca\\/g, '$LOCALAPPDATA\\MyOrca\\'],
  [/"\$LOCALAPPDATA\\Orca"/g, '"$LOCALAPPDATA\\MyOrca"'],
  [/"Orca\.(Markdown|Tabular)"/g, '"MyOrca.$1"'],
  [/\\resources\\bin"/g, '\\resources\\my-orca-bin"'],
  // "Open with" entries: My Orca registers no file types.
  [/^ *!insertmacro ORCA_REGISTER_DOCUMENT_(?:PROGID|OPEN_WITH) "[^\n]*\n/gm, ''],
  // By name alone these would also end the official app's terminals.
  [/^ *nsExec::Exec 'taskkill \/F \/IM "orca-terminal-daemon\.exe"[^\n]*\n *Pop \$0\n/gm, ''],
  // Agent hooks belong to the official app.
  [
    /^ *nsExec::Exec '"\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}" --orca-uninstall-remove-agent-hooks'\n *Pop \$0\n/gm,
    ''
  ]
]

const OFFICIAL_NAMES =
  /AppData\\Orca|LOCALAPPDATA\\Orca|"Orca\.|insertmacro ORCA_REGISTER_DOCUMENT_\w+ "|"orca-terminal-daemon|remove-agent-hooks'|\\resources\\bin/i

function rewriteInstallerScripts(sources) {
  const unmatched = new Set(REWRITES.map((_, index) => index))
  const result = {}
  for (const [name, source] of Object.entries(sources)) {
    let text = source.replaceAll('\r\n', '\n')
    REWRITES.forEach(([pattern, replacement], index) => {
      if (text.search(pattern) !== -1) {
        unmatched.delete(index)
        text = text.replace(pattern, replacement)
      }
    })
    const code = text.replace(/^\s*;.*$/gm, '')
    const leftover = code.match(OFFICIAL_NAMES)
    if (leftover) {
      throw new Error(`[my-orca] ${name} still names the official app: ${leftover[0]}`)
    }
    result[name] = text
  }
  if (unmatched.size > 0) {
    const missing = [...unmatched].map((index) => REWRITES[index][0].source).join('\n  ')
    throw new Error(`[my-orca] The official installer script changed; no match for:\n  ${missing}`)
  }
  return result
}

/** Returns the include path for a copy of config/nsis that touches only My Orca's own entries. */
function writeInstallerScripts(officialDir, outputDir) {
  const names = readdirSync(officialDir).filter((name) => name.endsWith('.nsh'))
  const scripts = rewriteInstallerScripts(
    Object.fromEntries(names.map((name) => [name, readFileSync(join(officialDir, name), 'utf8')]))
  )
  rmSync(outputDir, { recursive: true, force: true })
  mkdirSync(outputDir, { recursive: true })
  for (const [name, text] of Object.entries(scripts)) {
    writeFileSync(join(outputDir, name), text)
  }
  return join(outputDir, 'orca-installer-hooks.nsh')
}

module.exports = { rewriteInstallerScripts, writeInstallerScripts }
