import { readFile, lstat } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { protocol } from '../lib/channel.mjs'

const root = new URL('../', import.meta.url)
const safeId = /^[a-z][a-z0-9-]{0,62}$/
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

function check(condition, message) {
  if (!condition) throw new Error(message)
}

async function json(path) {
  const file = new URL(path, root)
  check((await lstat(file)).isFile(), 'Expected a regular JSON file')
  return JSON.parse(await readFile(file, 'utf8'))
}

// Fail closed until both a package format and a host installer exist.
export async function catalog(index) {
  if (index === undefined) index = await json('registry.json')
  check(index?.schemaVersion === 1 && typeof index.name === 'string'
    && Array.isArray(index.plugins) && Array.isArray(index.examples), 'Unsupported registry')
  check(index.plugins.length === 0, 'Installable packages are outside this draft')
  const rows = []
  const seen = new Set()
  for (const example of index.examples) {
    const id = example?.id
    check(typeof id === 'string' && safeId.test(id) && !seen.has(id), 'Invalid or duplicate ID')
    seen.add(id)
    const dir = 'examples/' + id + '/'
    check(example.manifest === dir + 'plugin.json', 'Invalid manifest path')
    for (const path of ['examples/', dir]) {
      check((await lstat(new URL(path.slice(0, -1), root))).isDirectory(), 'Expected a directory')
    }
    const m = await json(example.manifest)
    check(m.id === id && m.kind === 'channel' && m.protocol === protocol && m.license === 'MIT'
      && typeof m.version === 'string' && version.test(m.version)
      && m.runtime === 'node' && m.entry === 'index.mjs'
      && Array.isArray(m.permissions) && m.permissions.length === 0
      && Array.isArray(m.capabilities) && m.capabilities.includes('text')
      && m.capabilities.every(c => ['text', 'delivery-receipt'].includes(c)), 'Invalid example metadata')
    check((await lstat(new URL(dir + m.entry, root))).isFile(), 'Invalid example entry')
    rows.push({ id, version: m.version, kind: m.kind, status: 'example' })
  }
  return rows
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const index=await json('registry.json')
  const examples=await catalog(index)
  const adapters=index.adapters.map(({id,name,version,kind})=>({id,name,version,kind,status:'adapter'}))
  console.log(JSON.stringify({adapters,examples}, null, 2))
}
