import { vi } from 'vitest'

// Official tests keep checking official code: they see the official names and no gates.
// My Orca's own tests opt out with vi.unmock and check the real ones.
vi.mock('../../src/shared/my-orca/identity', () => ({
  MY_ORCA_APP_NAME: 'Orca',
  MY_ORCA_DATA_FOLDER: 'orca',
  MY_ORCA_HOME_FOLDER: '.orca',
  MY_ORCA_LOCAL_FOLDER: 'Orca',
  MY_ORCA_APP_ID: 'com.stablyai.orca',
  MY_ORCA_CLI_COMMAND: 'orca',
  MY_ORCA_CLI_FOLDER: 'bin',
  MY_ORCA_WORK_FOLDER: 'orca',
  MY_ORCA_REMOTE_FOLDER: '.orca-remote',
  MY_ORCA_WSL_FOLDER: '.orca-wsl',
  MY_ORCA_WS_PORT: 6768
}))
vi.mock('../../src/shared/my-orca/isolation', () => ({
  MY_ORCA_SHARED_FILES_DETAIL: 'official',
  MY_ORCA_UPDATES_DETAIL: 'official',
  mayWriteSharedAgentFiles: () => true,
  mayUpdateFromOfficialReleases: () => true,
  mayReportToOfficialProject: () => true
}))
