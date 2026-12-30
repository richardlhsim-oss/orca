const { basename, dirname } = require('node:path').win32

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Matches a folder in every spelling Orca saves: JSON-escaped, forward slashes, Git Bash and WSL. */
function folderPattern(folder) {
  const [drive, ...parents] = dirname(folder).split('\\')
  const letter = drive[0]
  const place = parents.map((part) => `${escaped(part)}\\k<slash>`).join('')
  return `((?:${letter}:|/mnt/${letter}|/${letter})(?<slash>\\\\+|/)${place})${escaped(basename(folder))}(?![\\w-]|\\.\\w)`
}

/** Rewrites saved paths into `from`'s own folders so they name `to`'s; the parents are the same. */
function pathRewriter(from, to) {
  const rules = [
    { pattern: folderPattern(from.data), name: basename(to.data) },
    { pattern: folderPattern(from.home), name: basename(to.home) }
  ]
  const everywhere = [
    ...rules.map((rule) => [new RegExp(rule.pattern, 'gi'), rule.name]),
    [
      new RegExp(
        `((?:%APPDATA%|\\$env:APPDATA)(?:\\\\+|/))${escaped(basename(from.data))}(?![\\w-]|\\.\\w)`,
        'gi'
      ),
      basename(to.data)
    ],
    [
      new RegExp(
        `((?:~|%USERPROFILE%|\\$HOME|\\$env:USERPROFILE)(?:\\\\+|/))${escaped(basename(from.home))}(?![\\w-]|\\.\\w)`,
        'gi'
      ),
      basename(to.home)
    ]
  ]
  const whole = rules.map((rule) => [
    new RegExp(`^((?:file:/{2,3}|/)?)${rule.pattern}`, 'i'),
    rule.name
  ])

  const inText = (text) =>
    everywhere.reduce(
      (out, [pattern, name]) => out.replace(pattern, (_, before) => before + name),
      text
    )
  // A saved path is the whole value; the same path inside a sentence is someone's words.
  const wholePath = (value) => {
    if (value.length > 1000 || value.includes('\n')) {
      return value
    }
    for (const [pattern, name] of whole) {
      if (pattern.test(value)) {
        return value.replace(pattern, (_, scheme, before) => scheme + before + name)
      }
    }
    return value
  }
  /** Copies `value` with its saved paths rewritten; `skip` names keys that hold people's or tools' text. */
  const inValue = (value, skip) => {
    if (typeof value === 'string') {
      return wholePath(value)
    }
    if (Array.isArray(value)) {
      return value.map((entry) => inValue(entry, skip))
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          wholePath(key),
          skip?.has(key) ? entry : inValue(entry, skip)
        ])
      )
    }
    return value
  }
  return { inText, inValue, wholePath, names: (text) => inText(text) !== text }
}

module.exports = { pathRewriter }
