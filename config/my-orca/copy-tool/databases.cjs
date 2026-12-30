const { createHash } = require('node:crypto')
const { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { DatabaseSync } = require('node:sqlite')

// The formats Orca 1.4.326 writes, for an app that was never opened.
const FORMATS = {
  'agent-session-domain.db': 2,
  'bot-items.sqlite': 8,
  'orchestration.db': 58,
  'profile-state.db': 3
}
const TEXT_KEYS = new Set(
  'output text content head command prompt reply summary label error old_string new_string task lastTurn providerFrame'.split(
    ' '
  )
)
const NAMES_A_FOLDER = "LIKE '%orca%'"

const hash = (text) => createHash('sha256').update(text).digest('hex')

function change(file, work) {
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA synchronous=OFF; BEGIN IMMEDIATE')
    const result = work(db)
    db.exec('COMMIT; PRAGMA wal_checkpoint(TRUNCATE)')
    return result
  } finally {
    db.close()
  }
}

/** Rewrites the saved paths in one JSON column and returns the rowids it changed. */
function rewriteJson(
  db,
  table,
  column,
  paths,
  edit = (value) => value,
  where = `"${column}" ${NAMES_A_FOLDER}`
) {
  const changed = []
  for (const row of db
    .prepare(`SELECT rowid AS id, "${column}" AS json FROM "${table}" WHERE ${where}`)
    .iterate()) {
    const next = JSON.stringify(edit(paths.inValue(JSON.parse(row.json), TEXT_KEYS)))
    if (next !== row.json) {
      changed.push([next, row.id])
    }
  }
  const update = db.prepare(`UPDATE "${table}" SET "${column}" = ? WHERE rowid = ?`)
  for (const row of changed) {
    update.run(...row)
  }
  return changed.map(([, id]) => id)
}

function stoppedLease(lease, now) {
  if (lease.claimStatus === 'released') {
    return lease
  }
  return {
    ...lease,
    claimStatus: 'released',
    ownerProcess: null,
    reservedSpawnToken: null,
    handoffStage: null,
    handoffOperationId: null,
    deathEvidence: {
      kind: 'pid-absent',
      detail: 'the chat was copied to another app',
      observedAt: now,
      ownerFence: lease.runtimeFence
    }
  }
}

function changeChats(file, paths, now = Date.now()) {
  return change(file, (db) => {
    let running = 0
    rewriteJson(
      db,
      'agent_session_records',
      'record_json',
      paths,
      (record) => {
        running += record.lease.claimStatus === 'released' ? 0 : 1
        const run = record.lastRunPlacement
        return {
          ...record,
          lease: stoppedLease(record.lease, now),
          // Names a process and background service of the other app, which this one must never reach for.
          ...(run?.kind === 'relayed'
            ? { lastRunPlacement: { kind: 'direct', fence: run.fence } }
            : {})
        }
      },
      '1'
    )
    const items = rewriteJson(db, 'journal_items', 'payload_json', paths)
    // The stored client copy of a changed row still holds the old path; without one Orca derives it.
    const forget = db.prepare(
      'UPDATE journal_items SET wire_version=NULL, wire_bytes=NULL, wire_json=NULL, wire_blob=NULL WHERE rowid=?'
    )
    items.forEach((id) => forget.run(id))
    rewriteJson(db, 'journal_queue_cards', 'payload_json', paths)
    rewriteJson(db, 'journal_submission_attempts', 'admission_body_json', paths)
    const move = db.prepare('UPDATE journal_rewind_checkpoints SET cwd=? WHERE cwd=?')
    for (const { cwd } of db.prepare('SELECT DISTINCT cwd FROM journal_rewind_checkpoints').all()) {
      move.run(paths.wholePath(cwd), cwd)
    }
    const held = db
      .prepare(
        `UPDATE journal_queue_cards SET payload_json=json_set(payload_json,'$.holdReason','send_failed')
         WHERE state='waiting' AND json_extract(payload_json,'$.holdReason') IS NULL`
      )
      .run().changes
    const waits = ['pr_pending_heads', 'pr_pending_actions', 'pr_event_deliveries'].reduce(
      (sum, table) => sum + Number(db.prepare(`DELETE FROM ${table}`).run().changes),
      0
    )
    return { running, held: Number(held), waits }
  })
}

function changeItems(file, paths) {
  return change(file, (db) => {
    rewriteJson(db, 'item_events', 'data', paths)
    db.exec("UPDATE item_events SET mail='sent' WHERE mail='owed'")
    db.exec(
      "UPDATE item_slack_intents SET state='terminal', terminal_reason='continue_in_orca', acked_revision=revision WHERE state='open'"
    )
  })
}

function changeWorkers(file, paths, now = new Date().toISOString()) {
  return change(file, (db) => {
    rewriteJson(
      db,
      'messages',
      'payload',
      paths,
      undefined,
      `payload ${NAMES_A_FOLDER} AND json_valid(payload)`
    )
    rewriteJson(
      db,
      'tasks',
      'result',
      paths,
      undefined,
      `result ${NAMES_A_FOLDER} AND json_valid(result)`
    )
    const live = "('starting','ready','start_unknown','stopping','stop_unknown')"
    const workers = db
      .prepare(`SELECT dispatch_id AS id FROM worker_dispatches WHERE state IN ${live}`)
      .all()
    db.prepare(
      `UPDATE worker_terminal_resources SET ownership_state='released', release_state='released', release_completed_at=?
       WHERE ownership_state IN ('owned','transferred')`
    ).run(now)
    db.prepare(
      `UPDATE worker_dispatches SET state='stopped', stage='process_stopped', updated_at=? WHERE state IN ${live}`
    ).run(now)
    db.prepare(
      "UPDATE dispatch_contexts SET status='failed', last_failure='stopped', completed_at=? WHERE status IN ('pending','dispatched')"
    ).run(now)
    db.exec("UPDATE tasks SET status='blocked' WHERE status='dispatched'")
    db.exec("UPDATE remote_run_links SET state='closed' WHERE state<>'closed'")
    db.prepare(
      "UPDATE question_threads SET status='closed', closed_at=? WHERE status='pending'"
    ).run(now)
    const mail = db
      .prepare('UPDATE messages SET read=1, delivered_at=COALESCE(delivered_at, ?) WHERE read=0')
      .run(now).changes
    return { workers: workers.length, mail: Number(mail) }
  })
}

function readProfile(db) {
  const split = new Map(
    db
      .prepare('SELECT domain, legacy_revision AS revision FROM profile_state_document_parts_meta')
      .all()
      .map((r) => [r.domain, r.revision])
  )
  const parts = db.prepare(
    'SELECT part_key AS key, payload FROM profile_state_document_parts WHERE domain=? ORDER BY ordinal'
  )
  const documents = {}
  for (const row of db
    .prepare('SELECT domain, payload, revision FROM profile_state_documents')
    .all()) {
    if (split.get(row.domain) !== row.revision) {
      documents[row.domain] = JSON.parse(row.payload)
      continue
    }
    let value = {}
    for (const part of parts.all(row.domain)) {
      const path = JSON.parse(part.key)
      if (path.length === 0) {
        value = JSON.parse(part.payload)
        continue
      }
      const holder = path.slice(0, -1).reduce((node, key) => (node[key] ??= {}), value)
      holder[path.at(-1)] = JSON.parse(part.payload)
    }
    documents[row.domain] = value
  }
  return documents
}

const switchedOff = (rules) =>
  Object.fromEntries(
    Object.entries(rules ?? {}).map(([name, rule]) => [
      name,
      rule && typeof rule === 'object' && 'enabled' in rule ? { ...rule, enabled: false } : rule
    ])
  )

function changeProfile(file, paths, from, to) {
  return change(file, (db) => {
    const before = readProfile(db)
    const after = paths.inValue(before)
    const settings = after.settings
    if (settings) {
      const same = (a, b) => a?.toLowerCase() === b.toLowerCase()
      if (same(settings.workspaceDir, from.work)) {
        settings.workspaceDir = to.work
        const older = { path: from.work, nestWorkspaces: settings.nestWorkspaces }
        settings.workspaceDirHistory = [
          older,
          ...(settings.workspaceDirHistory ?? []).filter(
            (entry) => !same(entry.path, from.work) && !same(entry.path, to.work)
          )
        ]
      }
      settings.workspaceCleanupPolicy = switchedOff(settings.workspaceCleanupPolicy)
      settings.nativeChatAutoContinueAfterUsageLimit = false
      settings.nativeChatResumeWorkOnRestart = false
    }
    for (const repo of after.repos ?? []) {
      if (repo.workspaceCleanupPolicy?.rules) {
        repo.workspaceCleanupPolicy.rules = switchedOff(repo.workspaceCleanupPolicy.rules)
      }
    }
    const automations = after.automations ?? []
    const bots = after.bots ?? []
    const off = {
      automations: automations.filter((entry) => entry.enabled).map((entry) => entry.name),
      bots: bots.filter((bot) => !bot.paused).map((bot) => bot.name),
      apps: bots.flatMap((bot) =>
        Object.keys(bot)
          .filter(
            (key) =>
              /^(slack|linear|github|discord|teams|telegram|lark|imessage)/i.test(key) && bot[key]
          )
          .map((key) => `${bot.name}: ${key}`)
      )
    }
    after.automations = automations.map((entry) => ({
      ...JSON.parse(paths.inText(JSON.stringify(entry))),
      enabled: false
    }))
    after.bots = bots.map((bot) => ({ ...bot, paused: true }))
    if (after.workspaceSession) {
      after.workspaceSession.activeWorktreeIdsOnShutdown = []
    }

    const revision =
      Number(db.prepare("SELECT value FROM profile_state_meta WHERE key='revision'").get().value) +
      1
    const now = Date.now()
    const save = db.prepare(
      'UPDATE profile_state_documents SET payload=?, content_hash=?, revision=?, updated_at=? WHERE domain=?'
    )
    for (const [domain, value] of Object.entries(after)) {
      const payload = JSON.stringify(value)
      if (payload !== JSON.stringify(before[domain])) {
        save.run(payload, hash(payload), revision, now, domain)
        // Orca reads the whole document again once its pieces are gone, and splits it on its next save.
        db.prepare('DELETE FROM profile_state_document_parts WHERE domain=?').run(domain)
        db.prepare('DELETE FROM profile_state_document_parts_meta WHERE domain=?').run(domain)
      }
    }
    db.prepare("UPDATE profile_state_meta SET value=? WHERE key='revision'").run(String(revision))
    return off
  })
}

const databaseFiles = (data) => [
  ...Object.keys(FORMATS)
    .filter((name) => name !== 'profile-state.db')
    .map((name) => [name, join(data, name)]),
  ...profileFolders(data).map((folder) => ['profile-state.db', join(folder, 'profile-state.db')])
]
function profileFolders(data) {
  const root = join(data, 'profiles')
  return existsSync(root) ? readdirSync(root).map((name) => join(root, name)) : []
}

/** Reads a closed app's database without creating side files next to it. */
function look(file, read) {
  const log = `${file}-wal`
  if (existsSync(log) && statSync(log).size > 0) {
    // The app did not close cleanly, so the last changes are only in the log.
    const folder = mkdtempSync(join(tmpdir(), 'orca-copy-'))
    try {
      const copy = join(folder, 'copy.db')
      copyFileSync(file, copy)
      copyFileSync(log, `${copy}-wal`)
      change(copy, () => {})
      return look(copy, read)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }
  const url = new URL(
    `file:///${file.replaceAll('\\', '/').replaceAll('%', '%25').replaceAll('#', '%23')}`
  )
  url.search = '?mode=ro&immutable=1'
  const db = new DatabaseSync(url, { readOnly: true })
  try {
    return read(db)
  } finally {
    db.close()
  }
}

/** A closed app's formats, or null for one that was never opened. */
function formats(data) {
  const found = {}
  for (const [name, file] of databaseFiles(data)) {
    if (existsSync(file)) {
      found[name] = Math.max(
        found[name] ?? 0,
        look(file, (db) => db.prepare('PRAGMA user_version').get().user_version)
      )
    }
  }
  return found
}

function check(data) {
  for (const [name, file] of databaseFiles(data)) {
    if (existsSync(file)) {
      const [answer] = look(file, (db) => db.prepare('PRAGMA quick_check(1)').all())
      if (answer.quick_check !== 'ok') {
        throw new Error(`${name} did not pass its check`)
      }
    }
  }
}

function counts(data) {
  const total = {
    bots: 0,
    chats: 0,
    'chat messages': 0,
    items: 0,
    'item comments': 0,
    automations: 0,
    projects: 0,
    workspaces: 0
  }
  const count = (name, sql) => {
    const file = join(data, name)
    return existsSync(file) ? look(file, (db) => db.prepare(sql).get().n) : 0
  }
  total.chats = count('agent-session-domain.db', 'SELECT count(*) n FROM agent_session_records')
  total['chat messages'] = count('agent-session-domain.db', 'SELECT count(*) n FROM journal_items')
  total.items = count('bot-items.sqlite', 'SELECT count(*) n FROM items')
  total['item comments'] = count(
    'bot-items.sqlite',
    "SELECT count(*) n FROM item_events WHERE kind='commented'"
  )
  for (const folder of profileFolders(data)) {
    const file = join(folder, 'profile-state.db')
    if (existsSync(file)) {
      const profile = look(file, readProfile)
      total.bots += profile.bots?.length ?? 0
      total.automations += profile.automations?.length ?? 0
      total.projects += profile.repos?.length ?? 0
      total.workspaces +=
        (profile.folderWorkspaces?.length ?? 0) + Object.keys(profile.worktreeMeta ?? {}).length
    }
  }
  return total
}

/** Saved values that still name the other app's folders, as "table.column" with how many rows. */
function leftovers(data, paths) {
  const found = []
  const holds = (value) =>
    typeof value === 'string'
      ? paths.wholePath(value) !== value
      : value && typeof value === 'object'
        ? Object.entries(value).some(
            ([name, entry]) =>
              paths.wholePath(name) !== name || (!TEXT_KEYS.has(name) && holds(entry))
          )
        : false
  const parsed = (text) => {
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  }
  for (const [name, file] of databaseFiles(data)) {
    if (!existsSync(file)) {
      continue
    }
    look(file, (db) => {
      const columns = db
        .prepare(
          `SELECT t.name AS "table", c.name AS "column" FROM sqlite_master t, pragma_table_info(t.name) c
           WHERE t.type='table' AND t.sql NOT LIKE 'CREATE VIRTUAL%' AND c.type NOT LIKE '%INT%' AND c.type NOT LIKE '%BLOB%'`
        )
        .all()
      for (const { table, column } of columns) {
        const rows = db.prepare(
          `SELECT "${column}" AS text FROM "${table}" WHERE "${column}" ${NAMES_A_FOLDER}`
        )
        let count = 0
        for (const { text } of rows.iterate()) {
          count += typeof text === 'string' && holds(parsed(text)) ? 1 : 0
        }
        if (count > 0) {
          found.push(`${name}: ${table}.${column} (${count})`)
        }
      }
    })
  }
  return found
}

module.exports = {
  FORMATS,
  changeChats,
  changeItems,
  changeProfile,
  changeWorkers,
  check,
  counts,
  formats,
  leftovers,
  profileFolders,
  readProfile
}
