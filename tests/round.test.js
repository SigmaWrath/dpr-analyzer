import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, roundToTenth } from '../src/dpr_core/analyze.js'
import { listAttacks, possiblePicks, sampleRound, whatIf } from '../src/dpr_core/round.js'

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} vs ${expected}`)
const total = values => [...values].reduce((a, b) => a + b, 0)

const attacks = [
  { name: 'Smite', damagef: '1d8+7+3d8+4d8+Cd8', hitf: 'Ad20c10%+14', times: 1 },
  { name: 'Dagger', damagef: '1d4+3', hitf: 'd20+7', times: 2 },
  { name: 'Fireball', damagef: '8d6', hitf: 'SAVE HALF', times: 1 },
]
const run = (options = {}) => analyze({ title: '', attacks, acs: { min: 10, max: 25, test: 20 }, isCritFail: true, ...options })

test('lists every attack', () => {
  const list = listAttacks(run().round)
  assert.deepEqual(list.map(({ name }) => name), ['Smite', 'Dagger (1 of 2)', 'Dagger (2 of 2)', 'Fireball'])
  assert.equal(new Set(list.map(({ id }) => id)).size, 4)
  assert.deepEqual(list.map(({ outcomes }) => outcomes.map(({ id }) => id).join()), ['miss,hit,crit', 'miss,hit,crit', 'miss,hit,crit', 'fail,success'])
  const formulas = ({ outcomes }) => outcomes.map(({ formula }) => formula)
  assert.deepEqual(formulas(list[0]), [undefined, '8d8+7', '17d8+7'])
  assert.deepEqual(formulas(list[3]), ['8d6', undefined])
  for (const { outcomes, name } of list) near(total(outcomes.map(({ probability }) => probability)), 1, name)

  assert.deepEqual(listAttacks(run({ isCritFail: false }).round)[0].outcomes.map(({ id }) => id), ['miss', 'hit'])
})

test('no picks is the same as the whole build', () => {
  const { round, crossSection, averages } = run()
  const { probability, average, dist } = whatIf(round, {})
  assert.equal(probability, 1)
  assert.equal(roundToTenth(average), averages[20])
  for (const [damage, prob] of Object.entries(crossSection)) near(dist.get(Number(damage)), prob, damage)
})

test('every combination of outcomes adds up to the whole build', () => {
  const { round, crossSection } = run()
  let combinations = [{}]
  for (const { id, outcomes } of listAttacks(round)) {
    combinations = combinations.flatMap(picks => outcomes.map(outcome => ({ ...picks, [id]: outcome.id })))
  }
  assert.equal(combinations.length, 54)

  const sum = new Map()
  let chance = 0
  for (const picks of combinations) {
    const { probability, dist } = whatIf(round, picks)
    near(total(dist.values()), 1, 'each distribution adds up to 1')
    chance += probability
    for (const [damage, prob] of dist) sum.set(damage, (sum.get(damage) ?? 0) + prob * probability)
  }
  near(chance, 1, 'all chances')
  for (const [damage, prob] of Object.entries(crossSection)) near(sum.get(Number(damage)), prob, damage)
})

test('picking outcomes', () => {
  const { round } = run()
  const crit = whatIf(round, { 'Smite#1': 'crit', 'Dagger#1': 'miss', 'Dagger#2': 'miss', 'Fireball#1': 'success' })
  near(crit.probability, 0.19 * 0.6 * 0.6 * 0.5, 'chance') // daggers need a 13 to hit
  near(crit.average, 83.5 + 14, 'average')
  assert.equal(Math.min(...crit.dist.keys()), 17 + 7 + 4)

  // Attacks without a pick can still go any way
  const any = whatIf(round, { 'Smite#1': 'crit' })
  near(any.probability, 0.19, 'chance')
  near(any.average, 83.5 + 2 * (0.35 * 5.5 + 0.05 * 8) + 21, 'average')
})

test('ignores picks that are impossible', () => {
  const { round } = run({ attacks: [{ name: 'Sure hit', damagef: '5', hitf: '99', times: 1 }] })
  assert.deepEqual(listAttacks(round)[0].outcomes.map(({ probability }) => probability), [0, 1])
  assert.deepEqual(possiblePicks(round, { 'Sure hit#1': 'miss' }), {})
  assert.deepEqual(possiblePicks(round, { 'Sure hit#1': 'crit', Other: 'hit' }), {})
  assert.deepEqual(possiblePicks(round, { 'Sure hit#1': 'hit' }), { 'Sure hit#1': 'hit' })
})

// Repeatable random numbers (mulberry32)
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('sample rounds follow the real odds', () => {
  const { round } = run()
  const random = seededRandom(1)
  const rolls = 100000
  for (const picks of [{}, { 'Smite#1': 'crit', 'Fireball#1': 'success' }]) {
    const { average, dist } = whatIf(round, picks)
    let sum = 0
    let hits = 0
    for (let i = 0; i < rolls; i++) {
      const { total: damage, results } = sampleRound(round, picks, random)
      assert.ok(dist.get(damage) > 0, `${damage} is possible`)
      assert.equal(total(Object.values(results).map(result => result.damage)), damage)
      for (const [id, outcome] of Object.entries(picks)) assert.equal(results[id].outcome, outcome)
      sum += damage
      if (results['Dagger#1'].outcome === 'hit') hits++
    }
    assert.ok(Math.abs(sum / rolls - average) < 0.5, `average: ${sum / rolls} vs ${average}`)
    assert.ok(Math.abs(hits / rolls - 0.35) < 0.01, `hits: ${hits / rolls}`)
  }
})

test('sample rounds work at the ends of the random range', () => {
  const { round } = run()
  assert.equal(sampleRound(round, {}, () => 0).results['Smite#1'].outcome, 'miss')
  assert.equal(sampleRound(round, {}, () => 1 - 1e-16).results['Smite#1'].outcome, 'crit')
  const sureHit = run({ attacks: [{ name: 'Sure hit', damagef: '5', hitf: '99', times: 1 }] }).round
  assert.deepEqual(sampleRound(sureHit, {}, () => 0), { total: 5, results: { 'Sure hit#1': { outcome: 'hit', damage: 5, used: [] } } })
})
