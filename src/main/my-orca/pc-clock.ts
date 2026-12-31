import { app } from 'electron'
import { loadWindowsNativeRegistry } from '../windows/windows-native-registry'

/** Whether this computer's own time setting is the 12-hour clock; its language alone does not say. */
export function pcUsesTwelveHourClock(): boolean {
  if (process.platform === 'win32') {
    try {
      const registry = loadWindowsNativeRegistry()
      const key = registry.getRegistryKey(registry.HK.CU, 'Control Panel\\International')
      const pattern = key?.sShortTime?.value
      if (typeof pattern === 'string' && /h/i.test(pattern)) {
        return !pattern.includes('H')
      }
    } catch {
      // Without the registry the region's usual clock stands in.
    }
  }
  const usual = new Intl.DateTimeFormat(app.getSystemLocale(), { hour: 'numeric' })
  return usual.resolvedOptions().hour12 === true
}
