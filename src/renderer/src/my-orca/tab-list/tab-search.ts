/** Whether a tab's name holds what was typed, in any part and whatever the capitals. */
export function tabNameMatches(name: string, query: string): boolean {
  return name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
}

/** The tab the keys act on: the one moved to while it still matches, else the first match. */
export function highlightedTab(matches: readonly string[], movedTo: string | null): string | null {
  return movedTo !== null && matches.includes(movedTo) ? movedTo : (matches[0] ?? null)
}

/** One row up or down from the highlighted tab; null past either end. */
export function tabBeside(
  matches: readonly string[],
  highlighted: string | null,
  step: 1 | -1
): string | null {
  return highlighted === null ? null : (matches[matches.indexOf(highlighted) + step] ?? null)
}
