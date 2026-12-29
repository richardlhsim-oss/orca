const { resolve } = require('node:path')
const { build } = require('./build-number.json')
const { version: officialVersion } = require('../../package.json')
const {
  MY_ORCA_APP_ID,
  MY_ORCA_APP_NAME,
  MY_ORCA_CLI_COMMAND,
  MY_ORCA_CLI_FOLDER,
  MY_ORCA_DATA_FOLDER
} = require('../../src/shared/my-orca/identity.ts')
const { writeInstallerScripts } = require('./installer-script.cjs')

// Build metadata rather than a prerelease, so version checks still read this as the official base.
const version = `${officialVersion}+my.${build}`
process.env.ORCA_LOCAL_BUILD_VERSION = version

const official = require('../electron-builder.config.cjs')

module.exports = {
  ...official,
  appId: MY_ORCA_APP_ID,
  productName: MY_ORCA_APP_NAME,
  protocols: [],
  // No publish target means no app-update.yml: the packaged app names no update feed.
  publish: null,
  // The package name becomes Electron's app name, and with it the %APPDATA% folder.
  extraMetadata: { ...official.extraMetadata, name: MY_ORCA_DATA_FOLDER, version },
  directories: { ...official.directories, output: 'dist/my-orca' },
  win: {
    ...official.win,
    executableName: MY_ORCA_APP_NAME,
    signtoolOptions: undefined,
    extraResources: [
      ...official.win.extraResources,
      {
        from: 'native/windows-cli-launcher/.build/orca.exe',
        to: `${MY_ORCA_CLI_FOLDER}/${MY_ORCA_CLI_COMMAND}.exe`
      }
    ]
  },
  nsis: {
    ...official.nsis,
    artifactName: `My-Orca-Setup-${officialVersion}-my.${build}-\${arch}.\${ext}`,
    include: writeInstallerScripts(
      resolve(__dirname, '../nsis'),
      resolve(__dirname, '../../.build/my-orca/nsis')
    )
  }
}
