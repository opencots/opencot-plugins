// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {petThemes} from '../lib/pet-themes.mjs'
const pack=JSON.parse(readFileSync(new URL('../examples/pets/themes.json',import.meta.url)))
test('companion packs produce a stable set of five native roles, never code or arbitrary paths',()=>{
  assert.deepEqual(petThemes(pack),pack.themes)
  assert.deepEqual(petThemes({...pack,themes:[...pack.themes].reverse()}),pack.themes)
  for(const change of [{id:'modou'},{id:'unsafe'},{name:'../bad'},{accent:'url(x)'},{name:'a\u202e'},{src:'file:///tmp'}]){
    const bad=structuredClone(pack)
    Object.assign(bad.themes[0],change)
    assert.throws(()=>petThemes(bad))
  }
  assert.throws(()=>petThemes({...pack,entry:'run.js'}))
  assert.throws(()=>petThemes({...pack,themes:[]}))
})
