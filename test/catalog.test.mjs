import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog } from '../scripts/catalog.mjs'

const example = { id: 'loopback', manifest: 'examples/loopback/plugin.json' }
const index = { schemaVersion: 1, name: 'Test', plugins: [], examples: [example] }

test('the offline example is discoverable without advertising an installable package', async () => {
  assert.deepEqual(await catalog(), [
    { id: 'loopback', version: '0.1.0', kind: 'channel', status: 'example' }
  ])
})

test('rejects incompatible indexes, duplicate IDs, path escapes and premature releases', async () => {
  for (const patch of [
    { schemaVersion: 2 }, { examples: [example, example] },
    { examples: [{ ...example, id: '../other' }] },
    { examples: [{ ...example, manifest: 'other.json' }] },
    { plugins: [{ id: 'unverified' }] }
  ]) await assert.rejects(catalog({ ...index, ...patch }))
})
