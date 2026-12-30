const { join } = require('node:path')

// Program folders are matched to tell the two apps' processes apart; nothing here writes to them.
function appSides(env = process.env) {
  const side = (name, data, home, work, program, local) => ({
    name,
    data: join(env.APPDATA, data),
    home: join(env.USERPROFILE, home),
    work: join(env.USERPROFILE, work, 'workspaces'),
    program: join(env.LOCALAPPDATA, 'Programs', program),
    local: join(env.LOCALAPPDATA, local)
  })
  return {
    official: side('Official Orca', 'orca', '.orca', 'orca', 'orca', 'Orca'),
    mine: side('My Orca', 'my-orca', '.my-orca', 'my-orca', 'My Orca', 'MyOrca')
  }
}

const claudeProjects = (env = process.env) => join(env.USERPROFILE, '.claude', 'projects')
const backupsFolder = (env = process.env) => join(env.USERPROFILE, 'Orca copy backups')

const COPY = [
  /^agent-session-(authority\.key|domain\.db|attachments)$/,
  /^bot-(items\.sqlite|work\.sqlite|look-around\.json|memory-history)$/,
  /^orchestration\.db(-incremental-conversion)?$/,
  /^(chat-scratch|agy-sessions|acp-instructions|acp-instructions-folders|agent-runtimes)$/,
  /^(plugins|plugins-data|skill-installs|speech-models|floating-workspace|terminal-history)$/,
  /^(Local Storage|Local State|background-run-usage|codex-pane-accounts\.json)$/,
  /^orca-(profile-index|stats|usage-readings|usage-worktree-history)\.json$/,
  /^orca-\w+-usage(-sources)?\.json$/,
  /^wsl-mapped-drive-answers\.json$/,
  /^profiles$/,
  /^Partitions$/
]
const PROFILE_COPY =
  /^(profile-state\.db(\.authority)?|active-view\.json|window-list\.json|browser-extensions|browser-site-permissions\.json|terminal-scrollback|settings\.json)$/
const HOME_COPY = /^(bots|settings\.json|keybindings\.json|host-settings)$/

const LOGINS = 'sign-ins stay with the app they were made in'
const SKIP = [
  [/account-session|browser-session-cookies|-accounts$|\.enc$/, LOGINS],
  [/^Partitions[\\/]/, LOGINS],
  [/^(bot-tool-credentials|telegram|lark|orca-google-triggers\.json)$/, LOGINS],
  [
    /^(orca-environments|orca-devices|orca-e2ee-keypair|remote-|paired-|mobile-)/,
    'paired phones and computers belong to one app'
  ],
  [
    /^(agent-hooks|claude-agent-view|claude-hook-plugin|codex-hook-trust|codex-project-trust|antigravity-workspace-trust|omp-managed|shell-wrappers|codex-runtime-home)/,
    "the app's own hooks and registrations"
  ],
  [
    /^(ai-vault|agent-model-catalog|bot-linked-skills|orca-github-cache|agy-discovery|acp-(listing-sessions|temp|tool-free))/,
    'rebuilt by the app'
  ],
  [
    /^(orca-workspace-cleanup|orca-worktree-removals|agent-session-(recovery|runtimes)|daemon|runtime|backend-service|terminal-reattach|orcad\.lock|orca-runtime|lockfile|\.profile-state-access)/,
    'only describes what was running'
  ],
  [
    /(-shm|-wal|\.bak)$|\.(backup|pre-migration)\./,
    'temporary or older copies of a file that is copied'
  ],
  [
    /^(logs|event-loop-delay|DevToolsActivePort|Crashpad|crash-reports|.*[Cc]ache.*|blob_storage|Session Storage|Shared Dictionary|SharedStorage|WebStorage|IndexedDB|Network|DIPS.*|Extension State|shared_proto_db|VideoDecodeStats|declarative_performance.*|Preferences|rate-limit-pty-cwd)/,
    'logs and browser caches'
  ],
  [
    /^(\.updaterId|bun-aot|host-installation|http1-|rollout-flags|orca-relay-region|agent-browser-config|agent-session-domain|codex-session-backfill|mcp-server-set-key|windows-acl-grant|wsl-usage|profile-state|browser-host-client|orca-secret-protection)/,
    "the app's own identity and housekeeping"
  ]
]
const RESET = [
  /^agent-session-(recovery|runtimes)/,
  /^(ai-vault|Session Storage|orcad\.lock|orca-runtime\.json|terminal-reattach-paint\.json|lockfile|logs)$/,
  /[Cc]ache/
]
const PROFILE_RESET =
  /^(orca-workspace-cleanup|orca-worktree-removals|profile-state\.db|orca-github-cache)/

const matches = (list, name) => list.some((pattern) => pattern.test(name))
const copies = (name) => matches(COPY, name)
const skipReason = (name) => SKIP.find(([pattern]) => pattern.test(name))?.[1]

module.exports = {
  HOME_COPY,
  PROFILE_COPY,
  PROFILE_RESET,
  RESET,
  appSides,
  backupsFolder,
  claudeProjects,
  copies,
  matches,
  skipReason
}
