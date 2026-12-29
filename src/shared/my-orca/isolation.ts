export const MY_ORCA_SHARED_FILES_DETAIL =
  'My Orca leaves agent settings, hooks and skills to the official Orca app.'
export const MY_ORCA_UPDATES_DETAIL = 'My Orca is updated only by running a new My Orca installer.'

/**
 * Whether this app may write Orca's hooks, skills, plugins or theme into other tools' folders
 * (~/.claude, ~/.codex, ~/.config/opencode, ~/.agents, WSL and SSH homes). The official app owns
 * those files, and both apps would keep rewriting each other's.
 */
export function mayWriteSharedAgentFiles(): boolean {
  return false
}

/** Official builds would replace this one, so nothing may check for, download or install them. */
export function mayUpdateFromOfficialReleases(): boolean {
  return false
}

/** Telemetry, crash reports and feedback would describe a build the official project never made. */
export function mayReportToOfficialProject(): boolean {
  return false
}
