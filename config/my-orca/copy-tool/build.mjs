// Packs the copy tool into the one file the owner double-clicks: node config/my-orca/copy-tool/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const here = import.meta.dirname
const out = join(here, '../../../dist/my-orca/Copy Orca data.cmd')
const read = (name) => readFileSync(join(here, name), 'utf8')
const modules = ['places', 'saved-paths', 'databases', 'folders', 'run'].map(
  (name) => `${JSON.stringify(`./${name}.cjs`)}: (module, require) => {\n${read(`${name}.cjs`)}\n}`
)
const program = `//PROGRAM
const files = {${modules.join(',\n')}}
const loaded = {}
const load = (name) => {
  if (!files[name]) { return require(name) }
  if (!loaded[name]) { loaded[name] = { exports: {} }; files[name](loaded[name], load) }
  return loaded[name].exports
}
load('./run.cjs').main(process.argv.slice(1))
`
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${read('launcher.cmd')}\n${program}`.replace(/\r?\n/g, '\r\n'))
console.log(out)
