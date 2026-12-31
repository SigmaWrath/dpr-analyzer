import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { parseState, saveFileName, serializeState } from '../src/saveFile.js'

const state = {
  title: 'Round 1: "Nova"',
  attacks: [
    { name: 'Dagger', damagef: '1d4+3', hitf: 'Ad20+7', times: 2, lane: 'bonus', riders: ['Smite', 'Luck'] },
    { name: 'Fireball', damagef: '8d6', hitf: 'SAVE HALF', times: 1, lane: 'action', riders: [] },
  ],
  riders: [
    { name: 'Smite', trigger: 'hit', effect: 'damage', value: '2d8', uses: 1, isBonusAction: true, condition: 'prone', save: 'SAVE', pool: 'Slots', values: { '4th': '5d8', '3rd': '' } },
    { name: 'Luck', trigger: 'miss', effect: 'reroll', value: '', uses: 0, isBonusAction: false, condition: '', save: '', pool: null, values: {} },
  ],
  pools: [{ name: 'Slots', tiers: [{ name: '4th', uses: 2 }, { name: '3rd', uses: 3 }] }],
  laneRiders: { action: ['Luck'], bonus: [], other: [] },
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
  assert.throws(() => parseWith({ version: 3 }), /newer version/)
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

test('rejects invalid riders', () => {
  const [smite, luck] = state.riders
  for (const changes of [
    { name: '' }, { trigger: 'save' }, { effect: 'reroll' }, { value: 'abc' }, { condition: 'stunned' }, { save: 'HALF' }, { pool: 'Unknown' },
    { values: { '4th': 'abc' } }, { condition: '', values: {} }, { condition: '', pool: null, value: '' }, { uses: -1 }, { uses: '1' }, { isBonusAction: 1 },
  ]) {
    assert.throws(() => parseWith({ riders: [{ ...smite, ...changes }, luck] }), /has a problem with/, JSON.stringify(changes))
  }
  assert.throws(() => parseWith({ riders: [smite, luck, luck] }), /repeated names/)
  assert.throws(() => parseWith({ riders: [luck] }), /the riders of "Dagger"/)
  assert.throws(() => parseWith({ laneRiders: { other: ['Unknown'] } }), /the other lane/)
  assert.throws(() => parseWithAttack({ lane: 'reaction' }), /the lane of "Dagger"/)
})

test('rejects invalid pools', () => {
  const withTiers = tiers => () => parseWith({ pools: [{ name: 'Slots', tiers }] })
  assert.throws(withTiers([]), /the pool "Slots"/)
  assert.throws(withTiers([{ name: '4th', uses: 0 }]), /the uses of "Slots"/)
  assert.throws(withTiers([{ name: '4th', uses: 1 }, { name: '4th', uses: 1 }]), /repeated names/)
  assert.throws(withTiers([{ name: '4th', uses: 1 }, { name: '', uses: 1 }]), /the tiers of "Slots"/)
  assert.throws(() => parseWith({ pools: [...state.pools, ...state.pools] }), /repeated names/)
})

test('files from version 1 still open', () => {
  const attacks = state.attacks.map(({ name, damagef, hitf, times }) => ({ name, damagef, hitf, times }))
  const old = parseWith({ version: 1, attacks, riders: undefined, pools: undefined, laneRiders: undefined })
  assert.deepEqual(old.attacks, attacks.map(attack => ({ ...attack, lane: 'action', riders: [] })))
  assert.deepEqual(old.riders, [])
  assert.deepEqual(old.pools, [])
  assert.deepEqual(old.laneRiders, { action: [], bonus: [], other: [] })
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
