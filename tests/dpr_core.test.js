import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { Die } from '../src/dpr_core/Die.js'
import { DiceFormula } from '../src/dpr_core/DiceFormula.js'
import { analyze, roundToTenth } from '../src/dpr_core/analyze.js'

// Results recorded from the original Python backend.
// Set PYTHON_RESULTS to a file path to compare against a different recording.
const fixture = process.env.PYTHON_RESULTS ?? new URL('./fixtures/python-results.json', import.meta.url)
const pythonResults = JSON.parse(readFileSync(fixture, 'utf8'))

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${message}: got ${actual}, expected ${expected}`)
}

function assertDistsMatch(actual, expected, message) {
  assert.deepEqual(Object.keys(actual), Object.keys(expected), message)
  for (const value of Object.keys(expected)) {
    assertClose(actual[value], expected[value], `${message}, damage ${value}`)
  }
}

function run(attacks, { isCritFail = false, min = '15', max = '16', test = '15' } = {}) {
  return analyze({
    title: 'Test',
    attacks: attacks.map(([damagef, hitf, times = 1], i) => ({ name: `Attack ${i}`, damagef, hitf, times })),
    acs: { min, max, test },
    isCritFail,
  })
}

function assertValidDist(dist) {
  const probs = Object.values(dist)
  assert.ok(probs.every(prob => prob >= -1e-12 && prob <= 1 + 1e-12))
  assertClose(probs.reduce((a, b) => a + b, 0), 1, 'sum of probabilities')
}

test('matches the Python backend', () => {
  assert.ok(pythonResults.length > 0)
  for (const { payload, expected } of pythonResults) {
    const label = JSON.stringify(payload)
    const actual = analyze(payload)
    assert.deepEqual(actual.averages, expected.averages, label)
    assertDistsMatch(actual.crossSection, expected.crossSection, label)
    assert.deepEqual(Object.keys(actual.threeD), Object.keys(expected.threeD), label)
    for (const ac of Object.keys(expected.threeD)) {
      assertDistsMatch(actual.threeD[ac], expected.threeD[ac], `${label}, AC ${ac}`)
    }
  }
})

test('die averages', () => {
  assertClose(new Die(20).avg(), 10.5, 'd20')
  assertClose(new Die(20, 'D').avg(), 7.175, 'Dd20')
  assertClose(new Die(20, 'A').avg(), 13.825, 'Ad20')
})

test('rounds ties to the even digit, like Python', () => {
  assert.equal(roundToTenth(7.25), 7.2)
  assert.equal(roundToTenth(7.75), 7.8)
  assert.equal(roundToTenth(7.26), 7.3)
})

test('saving throws ignore crits', () => {
  for (const save of ['SAVE', 'SAVE HALF']) {
    assert.deepEqual(run([['2d6', save]], { isCritFail: true }), run([['2d6', save]]))
  }
})

test('a flat 20 to hit is not a d20', () => {
  const result = run([['1d4', '20']], { isCritFail: true })
  assert.equal(result.averages[15], 2.5)
  assert.equal(result.crossSection[0], 0)
  assertValidDist(result.crossSection)
})

test('a flat 20 next to a d20 does not change the crit chance', () => {
  const { averages, threeD } = run([['1d4', '20+d20']], { isCritFail: true })
  const other = run([['1d4', 'd20+20']], { isCritFail: true })
  assert.deepEqual({ averages, threeD }, { averages: other.averages, threeD: other.threeD })
})

test('only 20-sided dice crit', () => {
  for (const die of ['d120', 'd200', 'd12']) {
    assert.deepEqual(run([['1d4', die]], { isCritFail: true }), run([['1d4', die]]))
  }
})

test('attacks that can do no damage', () => {
  for (const attacks of [[['1d4', 'd20', 0]], [['0d6', 'd20']], [['0', 'd20']]]) {
    const result = run(attacks)
    assert.equal(result.averages[15], 0)
    assertDistsMatch(result.crossSection, { 0: 1 }, JSON.stringify(attacks))
  }
})

test('rejects invalid formulas', () => {
  for (const formula of ['d0', 'abc', '', '1d6++2']) {
    assert.throws(() => new DiceFormula(formula))
  }
})

test('handles damage values that are very far apart', () => {
  const result = run([['1d4+1000000000', 'd20', 2]])
  assertValidDist(result.crossSection)
})
