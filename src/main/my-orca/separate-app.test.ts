import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { getDefaultWorkspaceDir } from '#shared/orca-profiles/constants'
import { windowsInstallLockPath } from '#shared/remote-runtime/serve-supervisor/serve-bundle-coordination'
import { MY_ORCA_APP_ID, MY_ORCA_DATA_FOLDER, MY_ORCA_WS_PORT } from '#shared/my-orca/identity'
import {
  mayReportToOfficialProject,
  mayUpdateFromOfficialReleases,
  mayWriteSharedAgentFiles
} from '#shared/my-orca/isolation'
import { ClaudeAgentViewService } from '../claude/agent-view/agent-view-service'
import { getRegisteredWindowsLauncherPath } from '../cli/packaged-assets/bundled-cli-launcher-path'
import { orcaUserDir } from '../credentials/orca-user-directory'
import { getUserKeybindingsPath } from '../keybindings/keybinding-file'
import { defaultProjectsDirectory } from '../runtime/repositories/default-create-project-parent'
import { DEFAULT_WS_PORT } from '../runtime/rpc/server/runtime-rpc-pairing-types'
import { resolveSettingsFilePath } from '../settings-file/settings-file-path'
import { registerOrcaProtocolClient } from '../startup/open-routing/orca-protocol-registration'
import { resolveConsent } from '../telemetry/consent'
import { loadElectronAutoUpdater } from '../updater/electron-updater-loader'
import { isBlockedOfficialRequest, withOfficialServiceGuard } from './official-service-guard'

vi.unmock('#shared/my-orca/identity')
vi.unmock('#shared/my-orca/isolation')

const HOME = resolve('/users/me')

describe('My Orca keeps to its own places', () => {
  it('uses its own data folder, home folder, settings and work folders', () => {
    const appData = join(HOME, 'AppData', 'Roaming')
    vi.stubEnv('APPDATA', appData)
    vi.stubEnv('XDG_CONFIG_HOME', '')
    const parent =
      process.platform === 'win32'
        ? appData
        : join(
            HOME,
            ...(process.platform === 'darwin' ? ['Library', 'Application Support'] : ['.config'])
          )
    const userData = join(parent, 'my-orca')
    expect(resolveSettingsFilePath(userData, undefined, HOME)).toBe(
      join(HOME, '.my-orca', 'settings.json')
    )
    expect(orcaUserDir()).toBe(join(homedir(), '.my-orca'))
    expect(getUserKeybindingsPath(HOME)).toBe(join(HOME, '.my-orca', 'keybindings.json'))
    expect(defaultProjectsDirectory(HOME)).toBe(join(HOME, 'my-orca', 'projects'))
    expect(getDefaultWorkspaceDir('C:\\Users\\me')).toBe('C:\\Users\\me\\my-orca\\workspaces')
    expect(windowsInstallLockPath(join('L'))).toBe(join('L', 'MyOrca', 'install.lock'))
    vi.unstubAllEnvs()
  })

  it('registers its own command, app id and port', () => {
    expect(getRegisteredWindowsLauncherPath('R')).toBe(join('R', 'my-orca-bin', 'my-orca.exe'))
    expect(MY_ORCA_APP_ID).toBe('com.my-orca.desktop')
    expect(DEFAULT_WS_PORT).toBe(6868)
    expect(MY_ORCA_WS_PORT).toBe(6868)
  })

  it("adds Claude's agent-view shortcut only to its own account folders", async () => {
    const userData = join(HOME, 'data')
    const own = join(userData, 'claude-profiles', 'a1', 'home')
    const reconcileConfig = vi.fn(async () => {})
    const service = new ClaudeAgentViewService(userData, {
      reconcileConfig,
      ensurePlugin: async () => 'plugin',
      listProfiles: async () => [],
      loginEnv: async () => ({ CLAUDE_CONFIG_DIR: join(HOME, '.claude') }),
      claudeOnPath: async () => true
    })
    await service.reconcile({})
    await service.prepareProfile(own)
    await service.prepareProfile(join(HOME, '.claude-work'))
    expect(reconcileConfig.mock.calls).toEqual([[join(own, 'settings.json'), true]])
  })

  it('never claims orca:// links, updates itself or reports to the official project', () => {
    const app = {
      isPackaged: true,
      isDefaultProtocolClient: () => false,
      setAsDefaultProtocolClient: vi.fn(() => true)
    }
    expect(registerOrcaProtocolClient(app, { platform: 'win32', desktopLaunch: true })).toBe(false)
    expect(app.setAsDefaultProtocolClient).not.toHaveBeenCalled()
    expect(() => loadElectronAutoUpdater()).toThrow('new My Orca installer')
    expect(mayUpdateFromOfficialReleases()).toBe(false)
    expect(mayWriteSharedAgentFiles()).toBe(false)
    expect(mayReportToOfficialProject()).toBe(false)
    expect(resolveConsent({ telemetry: undefined }).effective).toBe('disabled')
  })

  it('refuses official builds and report intake, and lets everything else through', async () => {
    for (const url of [
      'https://github.com/stablyai/orca/releases/latest/download/latest.yml',
      'https://github.com/stablyai/orca/releases/download/v1.4.327/orca-windows-setup.exe',
      'https://api.github.com/repos/stablyai/orca/releases',
      'https://www.orca.dev/v1/feedback'
    ]) {
      expect([url, isBlockedOfficialRequest(url)]).toEqual([url, true])
    }
    for (const url of [
      'https://api.github.com/repos/stablyai/orca/pulls',
      'https://github.com/someone/else/releases/latest',
      'https://api.anthropic.com/v1/messages'
    ]) {
      expect([url, isBlockedOfficialRequest(url)]).toEqual([url, false])
    }
    const fetch = vi.fn(async () => new Response('ok'))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the guard touches only fetch.
    const client = withOfficialServiceGuard({ fetch } as never)
    await expect(
      client.fetch('https://api.github.com/repos/stablyai/orca/releases')
    ).rejects.toThrow('does not use the official')
    expect(fetch).not.toHaveBeenCalled()
    await client.fetch('https://example.com/')
    expect(fetch).toHaveBeenCalledOnce()
  })
})

// Hook files are written only where mayWriteSharedAgentFiles() allows, and the rest only read or
// match these paths. A new entry here needs the same check.
const MAY_NAME_OFFICIAL_HOME = [
  'src/cli/bot-automation-eval/bot-automation-eval-host.ts',
  'src/main/agent-hooks/installation/commands/',
  'src/main/antigravity/hooks/',
  'src/main/codex/hooks/',
  'src/main/codex/trust/hooks/codex-hook-trust-cleanup.ts',
  'src/main/command-code/',
  'src/main/copilot/copilot-remote-hook-install.ts',
  'src/main/droid/hook-service.ts',
  'src/main/grok/grok-hook-remote-install.ts',
  'src/main/theme/external-palette-watcher.ts',
  'src/main/uninstall/orca-install-identity.ts',
  'src/main/wsl/',
  'src/shared/agent-hook-listener/configuration/orca-root-trace-read.ts'
]
const OFFICIAL_HOME =
  /(?:homedir\(\)|\bhome\w*|\w*Home|USERPROFILE|HOME|\w*APPDATA|appData)\W{1,6}(?:'Programs', ')?\.?[oO]rca['"`/\\]/

describe('official code merged later', () => {
  it('names no official folder outside the reviewed files', () => {
    const lines = execFileSync(
      'git',
      [
        'grep',
        '-E',
        `[.oO]rca['"\`/\\\\]`,
        '--',
        'src/main',
        'src/cli',
        'src/shared',
        'src/preload'
      ],
      { cwd: resolve(__dirname, '../../..'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    ).split('\n')
    const found = lines.filter((line) => {
      const name = line.slice(0, line.indexOf(':'))
      const code = line.slice(name.length + 1)
      return (
        name.endsWith('.ts') &&
        !/\.test\.|fixture|test-support|\/my-orca\/|bundled-skill-guides/.test(name) &&
        !MAY_NAME_OFFICIAL_HOME.some((allowed) => name.startsWith(allowed)) &&
        !/^\s*(?:\/\/|\*|\/\*)/.test(code) &&
        OFFICIAL_HOME.test(code)
      )
    })
    expect(found).toEqual([])
  })

  it('keeps the data folder name equal to the packaged app name', () => {
    const config = readFileSync(
      resolve(__dirname, '../../../config/my-orca/builder.config.cjs'),
      'utf8'
    )
    expect(config).toContain('name: MY_ORCA_DATA_FOLDER')
    expect(MY_ORCA_DATA_FOLDER).toBe('my-orca')
  })
})
