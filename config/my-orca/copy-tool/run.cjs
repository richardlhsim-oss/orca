const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { join } = require('node:path')
const places = require('./places.cjs')
const { pathRewriter } = require('./saved-paths.cjs')
const databases = require('./databases.cjs')
const {
  copyTree,
  filesNaming,
  measure,
  moveFolder,
  removeFolder,
  rewriteTextFiles
} = require('./folders.cjs')

const GB = 1024 ** 3
const SPARE = 2 * GB
const said = []
const say = (text = '') => {
  said.push(text)
  console.log(text)
}
const size = (bytes) =>
  bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.ceil(bytes / 1024 ** 2)} MB`
const when = (time) => (time ? new Date(time).toLocaleString() : 'never')
const two = (number) => String(number).padStart(2, '0')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

class Stop extends Error {}

function direction(name) {
  const { official, mine } = places.appSides()
  if (name === 'to-mine') {
    return { from: official, to: mine }
  }
  if (name === 'to-official') {
    return { from: mine, to: official }
  }
  throw new Stop('Unknown choice.')
}

function processes() {
  const command =
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}|{2}' -f $_.ProcessId,$_.Name,$_.ExecutablePath }"
  const out = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', command],
    {
      encoding: 'utf8',
      windowsHide: true
    }
  )
  return out
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [id, name, path] = line.split('|')
      return { id: Number(id), name, path: path.toLowerCase() }
    })
}

/** Chromium holds this file open for as long as the app runs, wherever it was installed. */
function holdsDataOpen(side) {
  try {
    fs.closeSync(fs.openSync(join(side.data, 'lockfile'), 'r'))
    return false
  } catch (error) {
    return error.code !== 'ENOENT'
  }
}

function assertClosed() {
  const sides = Object.values(places.appSides())
  const all = processes().filter((entry) => entry.id !== process.pid)
  const running = sides.flatMap((side) => {
    const roots = [side.program, side.local, side.data].map((path) => `${path.toLowerCase()}\\`)
    const names = all
      .filter((entry) => roots.some((root) => entry.path.startsWith(root)))
      .map((entry) => entry.name)
    return names.length > 0 || holdsDataOpen(side)
      ? [`  ${side.name}: ${[...new Set(names)].join(', ') || 'has its data open'}`]
      : []
  })
  if (running.length > 0) {
    throw new Stop(
      [
        'Not started, because this is still running:',
        ...running,
        '',
        'Close both apps. If this message comes back, a background part is still running:',
        'restart the PC and start this tool before you open either app.'
      ].join('\n')
    )
  }
}

function installedVersion(side) {
  const archive = join(side.program, 'resources', 'app.asar')
  return fs.existsSync(archive) ? require(join(archive, 'package.json')).version : null
}
const release = (version) => version.split(/[.+-]/).slice(0, 3).map(Number)
function newer(a, b) {
  const [left, right] = [release(a), release(b)]
  const at = left.findIndex((part, index) => part !== right[index])
  return at !== -1 && left[at] > right[at]
}

/** The version whose formats `databases.FORMATS` lists. */
const KNOWN_VERSION = '1.4.326'

function assertReadable(from, to, sourceFormats = databases.formats(from.data)) {
  const target = installedVersion(to)
  if (!target) {
    throw new Stop(
      `${to.name} is not installed on this PC. Install it first; it does not have to be opened.`
    )
  }
  if (!sourceFormats['profile-state.db']) {
    throw new Stop(`${from.name} has no data on this PC to copy.`)
  }
  const known = databases.formats(to.data)
  const source = installedVersion(from)
  for (const [name, format] of Object.entries(sourceFormats)) {
    const reads = Math.max(
      known[name] ?? 0,
      newer(KNOWN_VERSION, target) ? 0 : databases.FORMATS[name]
    )
    const readsMore = newer(target, KNOWN_VERSION) && source && !newer(source, target)
    if (format > reads && !readsMore) {
      throw new Stop(
        `${from.name}'s data is in a newer format than ${to.name} ${target} can read (${name}: ${format}, it reads ${reads}).\nUpdate ${to.name} first. Nothing was changed.`
      )
    }
  }
}

const inData = (test) => (name) => test(...name.split('\\'))
const copiedFromSource = inData((top, second, entry) => {
  if (!places.copies(top)) {
    return false
  }
  if (top === 'Partitions') {
    return second === undefined || second.startsWith('orca-plugin-')
  }
  return top !== 'profiles' || entry === undefined || places.PROFILE_COPY.test(entry)
})
// A database's log belongs to that database only: beside another one it would corrupt it.
const withoutLog = (name) => name.replace(/-(wal|shm|journal)$/, '')
const keptAtDestination = inData((...names) => {
  const [top, second, entry] = names.map(withoutLog)
  if (places.matches(places.RESET, top)) {
    return false
  }
  if (top === 'Partitions') {
    return !second?.startsWith('orca-plugin-')
  }
  if (top === 'profiles') {
    return (
      entry === undefined || !(places.PROFILE_COPY.test(entry) || places.PROFILE_RESET.test(entry))
    )
  }
  return !places.copies(top)
})
const homeCopied = (name) => places.HOME_COPY.test(name.split('\\')[0])
const isLogin = (name) =>
  /account-session|browser-session-cookies|^Partitions\\orca-browser/.test(name)

const secretsKey = (side) => {
  const file = join(side.data, 'Local State')
  return fs.existsSync(file) ? readJson(file).os_crypt?.encrypted_key : undefined
}

async function sizes(side) {
  const [data, home] = [await measure(side.data), await measure(side.home)]
  return {
    files: data.files + home.files,
    bytes: data.bytes + home.bytes,
    newest: Math.max(data.newest, home.newest)
  }
}

function assertRoom(bytes) {
  const { bavail, bsize } = fs.statfsSync(process.env.APPDATA)
  const free = bavail * bsize
  if (free < bytes + SPARE) {
    throw new Stop(
      `Not enough free disk space: this needs ${size(bytes + SPARE)} and there is ${size(free)}.`
    )
  }
  return free
}

async function plan(name) {
  const { from, to } = direction(name)
  assertClosed()
  assertReadable(from, to)
  const [source, target] = [await sizes(from), await sizes(to)]
  const free = assertRoom(source.bytes + target.bytes)
  say(`COPY EVERYTHING FROM ${from.name.toUpperCase()} TO ${to.name.toUpperCase()}`)
  say()
  say(
    `  From: ${from.name.padEnd(14)} ${size(source.bytes).padStart(8)}   last used ${when(source.newest)}`
  )
  say(
    `  To:   ${to.name.padEnd(14)} ${size(target.bytes).padStart(8)}   last used ${when(target.newest)}`
  )
  say(`  Free disk space: ${size(free)}`)
  say()
  say(`This REPLACES everything in ${to.name}. It does not add the two together:`)
  say(`bots, chats, items and settings that are only in ${to.name} will no longer be in it.`)
  say(`What ${to.name} has now goes to a backup first, in ${places.backupsFolder()}`)
  say(`${from.name} is only read, never changed.`)
  say(`Bots arrive paused and automations arrive switched off.`)
}

const stamp = (now = new Date()) =>
  `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`

const staged = (path) => `${path}.copying`
const roots = (side) => [
  { live: side.data, saved: 'AppData' },
  { live: side.home, saved: 'Home' }
]

async function removeStaged(side) {
  for (const { live } of roots(side)) {
    await removeFolder(staged(live))
  }
}

function backups() {
  const folder = places.backupsFolder()
  if (!fs.existsSync(folder)) {
    return []
  }
  return fs
    .readdirSync(folder)
    .map((name) => join(folder, name))
    .filter((path) => fs.existsSync(join(path, 'backup.json')))
    .map((path) => ({ path, ...readJson(join(path, 'backup.json')) }))
    .sort((a, b) => a.path.localeCompare(b.path))
}
const note = (path, record) =>
  fs.writeFileSync(join(path, 'backup.json'), JSON.stringify(record, null, 2))
const sideNamed = (name) => Object.values(places.appSides()).find((side) => side.name === name)

function removeLinks(links) {
  for (const link of links) {
    if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) {
      fs.unlinkSync(link)
    }
  }
}

async function putBack(backup) {
  for (const { live, saved } of roots(sideNamed(backup.app))) {
    const old = join(backup.path, saved)
    if (fs.existsSync(old)) {
      await removeFolder(live)
      await moveFolder(old, live)
    } else if (!backup.had.includes(saved)) {
      await removeFolder(live)
    }
  }
  removeLinks(backup.links)
  await removeFolder(backup.path)
}

/** Moves the destination into a dated backup, checks it, then moves the prepared folders into place. */
async function swapIn(to, links, finish) {
  assertClosed()
  const path = join(places.backupsFolder(), `${stamp()} ${to.name}`)
  fs.mkdirSync(path, { recursive: true })
  const present = roots(to).filter(({ live }) => fs.existsSync(live))
  const expected = await sizes(to)
  const record = {
    app: to.name,
    made: new Date().toISOString(),
    finished: false,
    had: present.map(({ saved }) => saved),
    links: [],
    files: expected.files,
    bytes: expected.bytes
  }
  note(path, record)
  try {
    for (const { live, saved } of present) {
      await moveFolder(live, join(path, saved))
    }
    const kept = await sizes({ data: join(path, 'AppData'), home: join(path, 'Home') })
    if (kept.files !== expected.files || kept.bytes !== expected.bytes) {
      throw new Error('The backup is not complete')
    }
    databases.check(join(path, 'AppData'))
    say(`  Backup made and checked: ${path} (${size(kept.bytes)})`)
    if (process.env.COPY_TOOL_FAIL === 'swap') {
      throw new Error('Test failure while replacing')
    }
    for (const { live } of roots(to)) {
      if (fs.existsSync(staged(live))) {
        await moveFolder(staged(live), live)
      }
    }
    for (const [link, target] of links) {
      record.links.push(link)
      note(path, record)
      fs.symlinkSync(target, link, 'junction')
    }
    await finish()
    note(path, { ...record, finished: true })
    return path
  } catch (error) {
    try {
      await putBack({ ...record, path })
    } catch (undo) {
      throw new Stop(
        `STOPPED: ${error.message}\n${to.name} could not be put back yet (${undo.message}). Do not open it.\nStart this tool again and it finishes putting it back. Everything is safe in: ${path}`
      )
    }
    throw error
  }
}

/** Claude finds a chat by the folder it ran in, so the moved bot folders lead to the same transcripts. */
function transcriptLinks(from, to) {
  const root = places.claudeProjects()
  if (!fs.existsSync(root)) {
    return []
  }
  const encode = (path) => path.replace(/[^A-Za-z0-9]/g, '-')
  return [
    [join(from.home, 'bots'), join(to.home, 'bots')],
    [from.data, to.data]
  ].flatMap(([old, next]) => {
    const prefix = `${encode(old)}-`
    return fs
      .readdirSync(root)
      .filter((name) => name.toLowerCase().startsWith(prefix.toLowerCase()))
      .map((name) => [join(root, `${encode(next)}-${name.slice(prefix.length)}`), join(root, name)])
      .filter(([link]) => !fs.lstatSync(link, { throwIfNoEntry: false }))
  })
}

function stageProfileIndex(from, to, keepSignIn) {
  const file = join(staged(to.data), 'orca-profile-index.json')
  if (!fs.existsSync(file)) {
    return
  }
  const own = join(to.data, 'orca-profile-index.json')
  const signedIn = new Map(
    (keepSignIn && fs.existsSync(own) ? readJson(own).profiles : []).map((entry) => [
      entry.id,
      entry.cloud
    ])
  )
  const index = readJson(file)
  index.profiles = index.profiles.map(({ cloud: _theirs, ...profile }) =>
    signedIn.get(profile.id) ? { ...profile, cloud: signedIn.get(profile.id) } : profile
  )
  fs.writeFileSync(file, JSON.stringify(index))
}

function notCopied(from) {
  const names = [
    ...fs.readdirSync(from.data).filter((name) => !places.copies(name)),
    ...databases
      .profileFolders(from.data)
      .flatMap((folder) =>
        fs.readdirSync(folder).filter((name) => !places.PROFILE_COPY.test(name))
      ),
    ...(fs.existsSync(from.home)
      ? fs.readdirSync(from.home).filter((name) => !places.HOME_COPY.test(name))
      : [])
  ]
  const reasons = new Map()
  for (const name of names) {
    const reason = places.skipReason(name) ?? 'NOT RECOGNISED, tell whoever maintains My Orca'
    reasons.set(reason, [...(reasons.get(reason) ?? []), name])
  }
  return reasons
}

function signInAgain(from, to, sameKey) {
  const typed = sameKey ? [] : ['keys and passwords typed into Orca settings']
  if (to.name !== 'My Orca') {
    return [`nothing: ${to.name} keeps its own sign-ins, phones and paired computers`, ...typed]
  }
  const out = [
    'Orca account, if you use one',
    'websites opened inside Orca',
    'phones and paired computers'
  ]
  const tools = join(from.home, 'bot-tool-credentials')
  if (fs.existsSync(tools) && fs.readdirSync(tools).length > 0) {
    const root = join(from.home, 'bots')
    for (const bot of fs.readdirSync(root)) {
      const file = join(root, bot, '.orca', 'bot-tools.json')
      const servers = fs.existsSync(file) ? (readJson(file).servers ?? []) : []
      servers
        .filter((server) => server.credential)
        .forEach((server) => out.push(`tool "${server.name}" of bot "${bot}"`))
    }
  }
  return [...out, ...typed]
}

async function run(name) {
  const started = Date.now()
  const { from, to } = direction(name)
  assertClosed()
  assertReadable(from, to)
  const [source, target] = [await sizes(from), await sizes(to)]
  assertRoom(source.bytes + target.bytes)
  const paths = pathRewriter(from, to)
  const data = staged(to.data)
  const home = staged(to.home)
  await removeStaged(to)
  try {
    say(`1. Reading ${from.name} and copying (${size(source.bytes)}; this is the long part)`)
    const forward = to.name === 'My Orca'
    const sameKey = secretsKey(from) === secretsKey(to)
    const pointTo = (path) => paths.wholePath(path)
    await copyTree(
      to.data,
      data,
      (entry) => keptAtDestination(entry) && !(forward && !sameKey && isLogin(entry))
    )
    await copyTree(to.home, home, (entry) => !homeCopied(entry))
    // Going back, the official app's own sign-ins must stay readable, so its key stays.
    const keepsOwnKey = !forward && secretsKey(to) !== undefined
    if (keepsOwnKey) {
      fs.copyFileSync(join(to.data, 'Local State'), join(data, 'Local State'))
    }
    const wanted = (entry) => copiedFromSource(entry) && !(keepsOwnKey && entry === 'Local State')
    const done = await copyTree(from.data, data, wanted, pointTo)
    await copyWriteAheadLogs(from.data, data)
    const homeDone = await copyTree(from.home, home, homeCopied, pointTo)
    stageProfileIndex(from, to, sameKey || !forward)
    say(
      `   ${(done.files + homeDone.files).toLocaleString()} files, ${size(done.bytes + homeDone.bytes)}, all arrived whole`
    )
    if (process.env.COPY_TOOL_FAIL === 'copy') {
      throw new Error('Test failure while copying')
    }

    say('2. Pointing saved folders at the new place and switching off what acts by itself')
    foldLogs(data)
    assertReadable(from, to, databases.formats(data))
    const before = databases.counts(data)
    const off = { automations: [], bots: [], apps: [] }
    for (const folder of databases.profileFolders(data)) {
      const file = join(folder, 'profile-state.db')
      if (fs.existsSync(file)) {
        const part = databases.changeProfile(file, paths, from, to)
        Object.keys(off).forEach((key) => off[key].push(...part[key]))
      }
    }
    const change = (file, work, nothing) =>
      fs.existsSync(join(data, file)) ? work(join(data, file), paths) : nothing
    const chats = change('agent-session-domain.db', databases.changeChats, {
      running: 0,
      held: 0,
      waits: 0
    })
    change('bot-items.sqlite', databases.changeItems)
    const work = change('orchestration.db', databases.changeWorkers, { workers: 0, mail: 0 })
    const settingsFiles = (entry) => entry.split('\\').length < 3 || entry.endsWith('settings.json')
    await rewriteTextFiles(home, homeCopied, paths)
    await rewriteTextFiles(join(data, 'agy-sessions'), settingsFiles, paths)
    databases.check(data)

    say(`3. Backing up ${to.name} and putting the copy in place`)
    const links = transcriptLinks(from, to)
    const result = {}
    const backup = await swapIn(to, links, async () => {
      result.counts = databases.counts(to.data)
      const wrong = Object.keys(before).filter((key) => before[key] !== result.counts[key])
      if (wrong.length > 0) {
        throw new Error(`These counts do not match: ${wrong.join(', ')}`)
      }
    })
    const left = [
      ...databases.leftovers(to.data, paths),
      ...(await filesNaming(to.home, homeCopied, paths)),
      ...(await filesNaming(
        to.data,
        (entry) =>
          /^(orca-|background-run-usage|profiles|plugins)/.test(entry) && copiedFromSource(entry),
        paths
      ))
    ]
    await report({
      from,
      to,
      before,
      after: result.counts,
      off,
      chats,
      work,
      left,
      sameKey: forward || sameKey,
      backup,
      seconds: Math.round((Date.now() - started) / 1000)
    })
  } catch (error) {
    await removeStaged(to)
    throw error
  }
}

const DATABASE = /\.(db|sqlite)$/
/** A closed app normally leaves no log; after a crash the last changes are only in it. */
async function copyWriteAheadLogs(from, to) {
  for (const folder of [from, ...databases.profileFolders(from)]) {
    for (const name of fs.readdirSync(folder)) {
      const copy = join(to, folder.slice(from.length), name.replace(/-wal$/, ''))
      if (name.endsWith('-wal') && DATABASE.test(copy) && fs.existsSync(copy)) {
        fs.copyFileSync(join(folder, name), `${copy}-wal`)
      }
    }
  }
}
function foldLogs(data) {
  const { DatabaseSync } = require('node:sqlite')
  for (const folder of [data, ...databases.profileFolders(data)]) {
    for (const name of fs.readdirSync(folder).filter((entry) => entry.endsWith('-wal'))) {
      const db = new DatabaseSync(join(folder, name.replace(/-wal$/, '')))
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      db.close()
    }
  }
}

async function report({
  from,
  to,
  before,
  after,
  off,
  chats,
  work,
  left,
  sameKey,
  backup,
  seconds
}) {
  const some = (names) => (names.length > 0 ? names.join(', ') : 'none')
  say()
  say(`DONE in ${Math.floor(seconds / 60)} min ${seconds % 60} s. Everything matches:`)
  say(`  ${''.padEnd(16)}${from.name.padStart(14)}${to.name.padStart(14)}`)
  for (const [key, value] of Object.entries(before)) {
    say(
      `  ${key.padEnd(16)}${value.toLocaleString().padStart(14)}${after[key].toLocaleString().padStart(14)}`
    )
  }
  say()
  say(`SWITCHED OFF in ${to.name}, so the two apps never both act:`)
  say(`  Bots, now paused: ${some(off.bots)}`)
  say(`  Automations and reminders: ${some(off.automations)}`)
  say(`  Chat apps, silent while their bot is paused: ${some(off.apps)}`)
  say(`  Automatic workspace clean-up, and continuing by itself after a usage limit or restart`)
  say(
    `  Chats that were running: ${chats.running}. Workers: ${work.workers}. Queued messages held: ${chats.held}. Undelivered agent mail marked read: ${work.mail}. Pull request waits dropped: ${chats.waits}`
  )
  say()
  say('SIGN IN OR PAIR AGAIN, if you use it:')
  signInAgain(from, to, sameKey).forEach((entry) => say(`  ${entry}`))
  say()
  say('NOT COPIED:')
  notCopied(from).forEach((names, reason) =>
    say(
      `  ${reason}: ${names.length <= 6 ? names.join(', ') : `${names.length} files and folders`}`
    )
  )
  say()
  if (left.length > 0) {
    say(`Old records that still name ${from.name}'s folders (history only, nothing uses them):`)
    left.slice(0, 12).forEach((entry) => say(`  ${entry}`))
    say()
  }
  say(`Backup of the old ${to.name}: ${backup}`)
  say('Delete that folder when you no longer need it. This report is saved in it.')
  fs.writeFileSync(join(backup, 'What was copied.txt'), said.join('\r\n'))
}

function listBackups() {
  const all = backups()
  if (all.length === 0) {
    throw new Stop('There are no backups yet.')
  }
  all.forEach((backup, index) =>
    say(`  ${index + 1}. ${backup.app}, saved ${when(backup.made)} (${size(backup.bytes)})`)
  )
}
function chosen(number) {
  const backup = backups()[Number(number) - 1]
  if (!backup) {
    throw new Stop('There is no backup with that number.')
  }
  return backup
}

async function planRestore(number) {
  const backup = chosen(number)
  assertClosed()
  const now = await sizes(sideNamed(backup.app))
  assertRoom(backup.bytes)
  say(`PUT ${backup.app.toUpperCase()} BACK AS IT WAS ON ${when(backup.made)}`)
  say()
  say(`  Backup: ${size(backup.bytes)}`)
  say(`  Now:    ${size(now.bytes)}, last used ${when(now.newest)}`)
  say()
  say(`This REPLACES everything in ${backup.app}. What it has now goes to a new backup first.`)
}

async function restore(number) {
  const backup = chosen(number)
  const to = sideNamed(backup.app)
  assertClosed()
  assertRoom(backup.bytes)
  try {
    for (const { live, saved } of roots(to)) {
      await removeFolder(staged(live))
      await copyTree(join(backup.path, saved), staged(live), () => true)
    }
    databases.check(staged(to.data))
    const made = await swapIn(to, [], async () => {
      const now = await sizes(to)
      if (now.files !== backup.files || now.bytes !== backup.bytes) {
        throw new Error('The restored files do not match the backup')
      }
    })
    say(`DONE. ${to.name} is back as it was on ${when(backup.made)}.`)
    say(`What it had before this: ${made}`)
  } catch (error) {
    await removeStaged(to)
    throw error
  }
}

/** A power cut can stop a swap between two moves; the unfinished backup says how to undo it. */
async function undoCutOff() {
  for (const backup of backups().filter((entry) => !entry.finished)) {
    assertClosed()
    say(`The last copy was cut off. Putting ${backup.app} back as it was...`)
    await putBack(backup)
    await removeStaged(sideNamed(backup.app))
    say('Done. Start again when you are ready.')
    say()
  }
}

async function main([command, argument]) {
  const commands = { plan, run, list: listBackups, 'plan-restore': planRestore, restore }
  try {
    await undoCutOff()
    await commands[command](argument)
  } catch (error) {
    say()
    say(
      error instanceof Stop
        ? error.message
        : `STOPPED: ${error.message}\nNothing was replaced; everything is as it was before.`
    )
    process.exitCode = 1
  }
}

module.exports = { main }
