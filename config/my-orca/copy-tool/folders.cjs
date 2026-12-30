const fs = require('node:fs')
const {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile
} = fs.promises
const { join, relative } = require('node:path')

const AT_ONCE = 8

/** Every file and link under `root`, never following a link. */
async function list(root, keep = () => true) {
  const files = []
  const links = []
  const folders = []
  const queue = [root]
  while (queue.length > 0) {
    await Promise.all(
      queue.splice(0, 64).map(async (folder) => {
        for (const entry of await readdir(folder, { withFileTypes: true })) {
          const path = join(folder, entry.name)
          const name = relative(root, path)
          if (!keep(name)) {
            continue
          }
          if (entry.isSymbolicLink()) {
            links.push(name)
          } else if (entry.isDirectory()) {
            folders.push(name)
            queue.push(path)
          } else {
            files.push(name)
          }
        }
      })
    )
  }
  return { files, links, folders }
}

/** Settles every worker before failing, so nothing is still writing while the caller cleans up. */
async function eachFile(files, work) {
  let next = 0
  const workers = await Promise.allSettled(
    Array.from({ length: AT_ONCE }, async () => {
      while (next < files.length) {
        await work(files[next++]).catch((error) => {
          next = files.length
          throw error
        })
      }
    })
  )
  const failed = workers.find((worker) => worker.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
}

async function measure(root, keep) {
  if (!fs.existsSync(root)) {
    return { files: 0, bytes: 0, newest: 0 }
  }
  const { files } = await list(root, keep)
  const total = { files: files.length, bytes: 0, newest: 0 }
  await eachFile(files, async (name) => {
    const { size, mtimeMs } = await stat(join(root, name))
    total.bytes += size
    total.newest = Math.max(total.newest, mtimeMs)
  })
  return total
}

/** Copies what `keep` admits and proves each file arrived whole; `target` may re-point a link. */
async function copyTree(from, to, keep, target = (path) => path) {
  if (!fs.existsSync(from)) {
    return { files: 0, bytes: 0 }
  }
  const { files, links, folders } = await list(from, keep)
  await mkdir(to, { recursive: true })
  for (const name of folders) {
    await mkdir(join(to, name), { recursive: true })
  }
  let bytes = 0
  await eachFile(files, async (name) => {
    const source = join(from, name)
    const copy = join(to, name)
    await copyFile(source, copy)
    const [before, after] = await Promise.all([stat(source), stat(copy)])
    if (before.size !== after.size) {
      throw new Error(`A file did not copy whole: ${name}`)
    }
    bytes += after.size
  })
  for (const name of links) {
    const points = await readlink(join(from, name))
    const folder = await stat(join(from, name)).then(
      (s) => s.isDirectory(),
      () => true
    )
    await symlink(target(points), join(to, name), folder ? 'junction' : 'file')
  }
  return { files: files.length, bytes }
}

/** Never `rmSync`: in this runtime it empties the folders that links point to, and stops at read-only files. */
const removeFolder = (path) =>
  rm(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })

/** Antivirus and Explorer hold a folder for moments at a time. */
async function moveFolder(from, to) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (attempt === 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) {
        throw error
      }
      await new Promise((done) => setTimeout(done, 500))
    }
  }
}

const TEXT_FILE =
  /\.(md|json|jsonc|jsonl|toml|ya?ml|txt|py|js|cjs|mjs|ts|ps1|sh|cmd|bat|csv|html)$/i
const LARGEST_TEXT = 1024 * 1024

async function rewriteTextFiles(root, keep, paths) {
  if (!fs.existsSync(root)) {
    return
  }
  const { files } = await list(root, keep)
  await eachFile(
    files.filter((name) => TEXT_FILE.test(name)),
    async (name) => {
      const path = join(root, name)
      const { size, atime, mtime } = await lstat(path)
      if (size > LARGEST_TEXT) {
        return
      }
      const bytes = await readFile(path)
      const text = bytes.toString('utf8')
      const next = paths.inText(text)
      if (next !== text && Buffer.from(text, 'utf8').equals(bytes)) {
        await writeFile(path, next)
        await utimes(path, atime, mtime)
      }
    }
  )
}

async function filesNaming(root, keep, paths) {
  if (!fs.existsSync(root)) {
    return []
  }
  const { files } = await list(root, keep)
  const found = []
  await eachFile(
    files.filter((name) => TEXT_FILE.test(name)),
    async (name) => {
      if (paths.names(await readFile(join(root, name), 'utf8'))) {
        found.push(name)
      }
    }
  )
  return found.sort()
}

module.exports = {
  copyTree,
  filesNaming,
  list,
  measure,
  moveFolder,
  removeFolder,
  rewriteTextFiles
}
