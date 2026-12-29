/** Names My Orca owns, so it never shares a path, port or registration with the official Orca. */
export const MY_ORCA_APP_NAME = 'My Orca'
/** Under %APPDATA%; must equal the packaged package.json name (config/my-orca/builder.config.cjs). */
export const MY_ORCA_DATA_FOLDER = 'my-orca'
/** Replaces `~/.orca`. */
export const MY_ORCA_HOME_FOLDER = '.my-orca'
/** Under %LOCALAPPDATA%; the installer script is rewritten to the same folder. */
export const MY_ORCA_LOCAL_FOLDER = 'MyOrca'
export const MY_ORCA_APP_ID = 'com.my-orca.desktop'
export const MY_ORCA_CLI_COMMAND = 'my-orca'
/** Under resources; the only folder registered on PATH, so `orca` keeps meaning the official app. */
export const MY_ORCA_CLI_FOLDER = 'my-orca-bin'
/** Replaces `~/orca` (workspaces and projects). */
export const MY_ORCA_WORK_FOLDER = 'my-orca'
export const MY_ORCA_REMOTE_FOLDER = '.my-orca-remote'
export const MY_ORCA_WSL_FOLDER = '.my-orca-wsl'
/** The official app prefers 6768 and falls back up to 6799. */
export const MY_ORCA_WS_PORT = 6868
