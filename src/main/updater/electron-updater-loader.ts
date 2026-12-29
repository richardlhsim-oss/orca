import type { autoUpdater as electronUpdaterAutoUpdater } from 'electron-updater'
import { MY_ORCA_UPDATES_DETAIL } from '#shared/my-orca/isolation'

export type ElectronAutoUpdater = typeof electronUpdaterAutoUpdater

export function loadElectronAutoUpdater(): ElectronAutoUpdater {
  // Every check, download and install needs this module, so refusing it here covers them all.
  throw new Error(MY_ORCA_UPDATES_DETAIL)
}
