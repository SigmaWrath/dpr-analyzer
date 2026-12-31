import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { parseState, saveFileName, serializeState } from '../src/saveFile.js'

const state = {
  title: 'Round 1: "Nova"',
  attacks: [
    { name: 'Dagger', damagef: '1d4+3', hitf: 'Ad20+7', times: 2 },
    { name: 'Fireball', damagef: '8d6', hitf: 'SAVE HALF', times: 1 },
  ],
  acs: { min: '10', max: '', test: '15' },
  graphColor: '#21b1ceff',
  lowColor: '#102030',
  isCritFail: true,
  input: { name: 'Unfinished', damage: '1d', attackRoll: '', isSave: false, saveType: 'SAVE', times: '' },
}

// Parse the state with some changes made to the file
const parseWith = changes => parseState(serializeState({ ...state, ...changes }))
const parseWithAttack = changes => parseWith({ attacks: [{ ...state.attacks[0], ...changes }] })

test('a saved state can be restored', () => {
  assert.deepEqual(parseState(serializeState(state)), state)
})

test('an empty build can be restored', () => {
  assert.deepEqual(parseWith({ attacks: [] }).attacks, [])
})

test('the low color can be automatic, and is in files from before it existed', () => {
  assert.equal(parseWith({ lowColor: null }).lowColor, null)
  assert.equal(parseWith({ lowColor: undefined }).lowColor, null)
})

test('the number of attacks may be text, as typed into the input', () => {
  assert.equal(parseWithAttack({ times: '3' }).attacks[0].times, 3)
})

test('rejects files that are not saves', () => {
  assert.throws(() => parseState('not json'), /valid JSON/)
  for (const text of ['null', '[]', '5', '{"title": "Other"}']) {
    assert.throws(() => parseState(text), /wasn't saved from DPR Analyzer/)
  }
  assert.throws(() => parseWith({ version: 2 }), /different version/)
})

test('rejects invalid settings', () => {
  for (const changes of [
    { title: 5 }, { attacks: {} }, { attacks: [null] }, { acs: {} }, { acs: { ...state.acs, min: 'x' } },
    { acs: { ...state.acs, max: '100' } }, { graphColor: 'url(x)' }, { lowColor: 'red' }, { isCritFail: 'yes' }, { input: null },
  ]) {
    assert.throws(() => parseWith(changes), /has a problem with/, JSON.stringify(changes))
  }
})

test('rejects invalid attacks', () => {
  for (const changes of [
    { name: '' }, { name: undefined }, { damagef: 'd0' }, { damagef: 'abc' }, { damagef: 5 },
    { hitf: '' }, { hitf: 'SAVED' }, { times: -1 }, { times: 1.5 }, { times: null },
  ]) {
    assert.throws(() => parseWithAttack(changes), /has a problem with/, JSON.stringify(changes))
  }
  assert.throws(() => parseWith({ attacks: [state.attacks[0], state.attacks[0]] }), /repeated names/)
})

test('file names are safe', () => {
  assert.equal(saveFileName('New Build Round 1'), 'New-Build-Round-1.json')
  assert.equal(saveFileName('../a/b: c?'), 'a-b-c.json')
  assert.equal(saveFileName('!!!'), 'dpr-analyzer.json')
})

test('every example build can be imported', () => {
  const folder = new URL('../examples/', import.meta.url)
  const files = readdirSync(folder).filter(file => file.endsWith('.json'))
  assert.ok(files.length > 0)
  for (const file of files) {
    const { title } = parseState(readFileSync(new URL(file, folder), 'utf8'))
    assert.equal(saveFileName(title), file)
  }
})
