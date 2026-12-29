import { join } from 'node:path'
import { MY_ORCA_CLI_COMMAND, MY_ORCA_CLI_FOLDER } from '#shared/my-orca/identity'

// Why `orca-ide` on Linux: GNOME Orca ships /usr/bin/orca, so the CLI never claims that name.
export const LINUX_CLI_COMMAND_NAME = 'orca-ide'

/** The command users type. `bin/orca.exe` serves only this app's own terminals and agents. */
export function getRegisteredWindowsLauncherPath(resourcesPath: string): string {
  return join(resourcesPath, MY_ORCA_CLI_FOLDER, `${MY_ORCA_CLI_COMMAND}.exe`)
}

// Keep path-only callers independent of cli-installer's Electron dependency.
export function getBundledLauncherPath(
  platform: NodeJS.Platform,
  resourcesPath: string
): string | null {
  if (platform === 'darwin') {
    return join(resourcesPath, 'bin', 'orca')
  }
  if (platform === 'linux') {
    return join(resourcesPath, 'bin', LINUX_CLI_COMMAND_NAME)
  }
  if (platform === 'win32') {
    return join(resourcesPath, 'bin', 'orca.exe')
  }
  return null
}
