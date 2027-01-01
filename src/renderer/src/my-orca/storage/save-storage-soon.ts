const SAVE_AFTER_MS = 200
let timer = 0

/** Gets what localStorage holds onto the disk, so that an app that is killed has kept it. */
export function saveStorageSoon(): void {
  timer ||= window.setTimeout(() => {
    timer = 0
    void window.api?.app.saveWebStorageNow?.().catch(() => {})
  }, SAVE_AFTER_MS)
}
