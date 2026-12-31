import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DiceFormula, formulaError, simplifyFormula } from '../src/dpr_core/DiceFormula.js'
import { Attack, critVersion } from '../src/dpr_core/Attack.js'

const sum = rolls => rolls.reduce((a, b) => a + b, 0)

// Distribution found by going through every combination of dice, to compare against.
// total turns the faces that were rolled into a result.
function enumerate(diceSides, total) {
  let rolls = [[]]
  for (const sides of diceSides) {
    rolls = rolls.flatMap(roll => Array.from({ length: sides }, (_, i) => [...roll, i + 1]))
  }
  const dist = new Map()
  for (const roll of rolls) dist.set(total(roll), (dist.get(total(roll)) ?? 0) + 1 / rolls.length)
  return dist
}

function assertDist(actual, expected, message) {
  assert.deepEqual([...actual.keys()].sort((a, b) => a - b), [...expected.keys()].sort((a, b) => a - b), message)
  for (const [value, prob] of expected) {
    assert.ok(Math.abs(actual.get(value) - prob) < 1e-12, `${message}, total ${value}: ${actual.get(value)} vs ${prob}`)
  }
}

const atLeast = min => roll => Math.max(roll, min)
const cases = [
  // formula, dice, total, and the same for a critical hit
  ['2Ad6', [6, 6, 6, 6], r => Math.max(r[0], r[1]) + Math.max(r[2], r[3])],
  ['A2d6', [6, 6, 6, 6], r => Math.max(r[0] + r[1], r[2] + r[3])],
  ['D2d6', [6, 6, 6, 6], r => Math.min(r[0] + r[1], r[2] + r[3])],
  ['E2d4', [4, 4, 4, 4, 4, 4], r => Math.max(r[0] + r[1], r[2] + r[3], r[4] + r[5])],
  ['2A2d4', Array(8).fill(4), r => Math.max(r[0] + r[1], r[2] + r[3]) + Math.max(r[4] + r[5], r[6] + r[7])],
  ['2d6f3', [6, 6], r => sum(r.map(atLeast(3)))],
  ['Ad8f3', [8, 8], r => atLeast(3)(Math.max(...r))],
  ['Dd8f3', [8, 8], r => atLeast(3)(Math.min(...r))],
  ['A2d6f3+d4+5', [6, 6, 6, 6, 4], r => {
    const [a, b, c, d] = r.map(atLeast(3))
    return Math.max(a + b, c + d) + r[4] + 5
  }],
]

test('new formulas match every combination of dice', () => {
  for (const [formula, dice, total] of cases) {
    const expected = enumerate(dice, total)
    const actual = new DiceFormula(formula)
    assertDist(actual.frequencies(), expected, formula)
    const avg = sum([...expected].map(([value, prob]) => value * prob))
    assert.ok(Math.abs(actual.avgRoll() - avg) < 1e-12, `${formula} average`)
  }
})

test('critical hits roll twice as many dice', () => {
  for (const [formula, sameAs] of [
    ['2d6f3+4', '4d6f3+4'],
    ['2Ad6', '4Ad6'],
    ['Ad6', '2Ad6'],
    ['A2d6', 'A4d6'], // the whole set is still rolled twice
    ['2A2d6', '2A4d6'],
  ]) {
    const crit = new DiceFormula(formula, { isCritHit: true })
    const expected = new DiceFormula(sameAs)
    assertDist(crit.frequencies(), expected.frequencies(), formula)
    assert.ok(Math.abs(crit.avgRoll() - expected.avgRoll()) < 1e-12, formula)
  }
})

// Chances to hit and crit, by going through every roll of the d20
function enumerateAttack(dice, pick, { bonus, ac, critFrom, floor = 1 }) {
  let hit = 0
  let crit = 0
  for (const [natural, prob] of enumerate(dice, pick)) {
    const hits = natural === 20 || (natural !== 1 && Math.max(natural, floor) + bonus >= ac)
    if (hits && natural >= critFrom) crit += prob
    else if (hits) hit += prob
  }
  return { hit, crit }
}

test('crit ranges', () => {
  const best = r => Math.max(...r)
  for (const [toHitf, dice, pick, options] of [
    ['d20+5', [20], best, { critFrom: 20 }],
    ['d20c5%+5', [20], best, { critFrom: 20 }],
    ['d20c10%+5', [20], best, { critFrom: 19 }],
    ['1d20c15%+5', [20], best, { critFrom: 18 }],
    ['Ad20c10%+5', [20, 20], best, { critFrom: 19 }],
    ['Dd20c10%+5', [20, 20], r => Math.min(...r), { critFrom: 19 }],
    ['Ed20c15%+5', [20, 20, 20], best, { critFrom: 18 }],
    ['d20c95%+5', [20], best, { critFrom: 2 }],
    ['d20f10+5', [20], best, { critFrom: 20, floor: 10 }],
    ['Ad20f10c10%+5', [20, 20], best, { critFrom: 19, floor: 10 }],
  ]) {
    const attack = new Attack({ name: '', damagef: '2d6+3', toHitf, isCrit: true })
    for (const ac of [5, 15, 23, 24, 25, 30]) {
      const { hit, crit } = enumerateAttack(dice, pick, { bonus: 5, ac, ...options })
      const label = `${toHitf} against AC ${ac}`
      assert.ok(Math.abs(attack.probToHit(ac) - hit) < 1e-12, `${label}: hit`)
      assert.ok(Math.abs(attack.probToCrit(ac) - crit) < 1e-12, `${label}: crit`)

      const dist = attack.damageDist(ac)
      assert.ok(Math.abs(sum([...dist.values()]) - 1) < 1e-12, `${label}: total`)
      const avg = sum([...dist].map(([value, prob]) => value * prob))
      assert.ok(Math.abs(attack.damageAvg(ac) - avg) < 1e-12, `${label}: average`)
    }
  }
})

test('crit-only dice', () => {
  const both = (formula, normal, crit) => {
    assertDist(new DiceFormula(formula).frequencies(), new DiceFormula(normal).frequencies(), `${formula} normally`)
    const critFormula = new DiceFormula(formula, { isCritHit: true })
    assertDist(critFormula.frequencies(), new DiceFormula(crit).frequencies(), `${formula} on a crit`)
    assert.ok(Math.abs(critFormula.avgRoll() - new DiceFormula(crit).avgRoll()) < 1e-12, formula)
  }
  both('2d6+4+C1d8', '2d6+4', '4d6+4+1d8') // not doubled on a crit
  both('C1d8+C1d8', '0', '2d8')
  both('1d8+C1d8', '1d8', '3d8') // grouped apart from the normal d8
  both('C2d6f3+1', '1', '2d6f3+1')
  both('CA2d6', '0', 'A2d6') // a set isn't doubled either

  // Only crits add the extra damage
  const attack = isCrit => new Attack({ name: '', damagef: '2d6+C1d8', toHitf: 'd20+5', isCrit })
  assertDist(attack(false).damageDist(15), new Attack({ name: '', damagef: '2d6', toHitf: 'd20+5' }).damageDist(15), 'crits off')
  const withCrits = attack(true)
  assert.ok(Math.abs(withCrits.damageAvg(15) - (0.5 * 7 + 0.05 * (14 + 4.5))) < 1e-12)

  assert.equal(formulaError('C1d8+2d6'), '')
  assert.match(formulaError('d20+C1d4', { isAttackRoll: true }), /only work in damage formulas/)
  for (const formula of ['C', 'C5', 'c1d8', '1Cd8', '1dC8']) {
    assert.equal(formulaError(formula), 'Invalid dice formula', formula)
  }
})

test('maxed crit dice', () => {
  const both = (formula, normal, crit) => {
    assertDist(new DiceFormula(formula).frequencies(), new DiceFormula(normal).frequencies(), `${formula} normally`)
    const critFormula = new DiceFormula(formula, { isCritHit: true })
    assertDist(critFormula.frequencies(), new DiceFormula(crit).frequencies(), `${formula} on a crit`)
    assert.ok(Math.abs(critFormula.avgRoll() - new DiceFormula(crit).avgRoll()) < 1e-12, formula)
  }
  both('2d6m+4', '2d6+4', '2d6+12+4')
  both('1d8m+7+3d8', '1d8+7+3d8', '1d8+8+7+6d8') // only the dice with m are maxed
  both('d8m+2d8m', '3d8', '3d8+24')
  both('A2d6m', 'A2d6', 'A2d6+12')
  both('2Ad6m', '2Ad6', '2Ad6+12')
  both('2d6f3r1m', '2d6r1f3', '2d6f3r1+12')
  both('2d6mf3', '2d6f3', '2d6f3+12') // any order
  both('2d6m+C1d8', '2d6', '2d6+12+1d8')
  both('0d6m', '0', '0')

  const attack = new Attack({ name: '', damagef: '2d6m+4', toHitf: 'd20+5', isCrit: true })
  assert.ok(Math.abs(attack.damageAvg(15) - (0.5 * 11 + 0.05 * 23)) < 1e-12)
  const critsOff = new Attack({ name: '', damagef: '2d6m+4', toHitf: 'd20+5' })
  assert.ok(Math.abs(critsOff.damageAvg(15) - 0.55 * 11) < 1e-12)

  assert.match(formulaError('2d6mm'), /only once per die/)
  assert.match(formulaError('d20m+5', { isAttackRoll: true }), /only work in damage formulas/)
  assert.match(formulaError('C1d8m'), /aren't doubled/)
  for (const formula of ['2d6m5', 'm2d6', '2d6M', '5m']) {
    assert.equal(formulaError(formula), 'Invalid dice formula', formula)
  }
})

test('crit versions of formulas', () => {
  for (const [formula, expected] of [
    ['2d6+4', '4d6+4'],
    ['d8', '2d8'],
    ['1d8+7+3d8+4d8+Cd8', '17d8+7'],
    ['1d8m+7+3d8+4d8+Cd8', '16d8+15'],
    ['2d6f3+2d6', '4d6f3+4d6'], // these aren't alike
    ['5-1d4', '5-1d4'],
    ['3-1d4-5', '-1d4-2'],
    ['0d6', '0'],
    ['d6-d6', '2d6-1d6'],
    ['A2d6+A2d6', '2A4d6'],
    ['2d6m+4', '2d6+16'],
    ['1d8m+7+3d8', '7d8+15'],
    ['A2d6', 'A4d6'],
    ['2Ad6f3r1', '4Ad6f3r1'],
    ['A2d6m', 'A2d6+12'],
    ['2d6-1d4-2', '4d6-1d4-2'],
    ['-1+d6', '2d6-1'],
    ['d6-C1d4', '2d6-1d4'],
    ['5+3', '8'],
    ['C2d6f3', '2d6f3'],
  ]) {
    assert.equal(simplifyFormula(formula, { isCritHit: true }), expected)
    // It has to deal the same damage as the engine's crits
    assertDist(new DiceFormula(simplifyFormula(formula, { isCritHit: true })).frequencies(), new DiceFormula(formula, { isCritHit: true }).frequencies(), formula)
  }
  assert.throws(() => simplifyFormula('2d'), /Invalid dice formula/)
  assert.equal(critVersion({ damagef: '2d6', hitf: 'd20+5' }), '4d6')
  for (const hitf of ['SAVE', 'SAVE HALF', '99']) assert.equal(critVersion({ damagef: '2d6', hitf }), null)
})

test('simplified formulas on a regular hit', () => {
  for (const [formula, expected] of [
    ['1d8m+7+3d8+4d8+Cd8', '8d8+7'],
    ['2d6+4', '2d6+4'],
    ['d8', '1d8'],
    ['2d6f3+2d6+1+2', '2d6f3+2d6+3'],
    ['A2d6+A2d6', '2A2d6'],
    ['3-1d4-5', '-1d4-2'],
    ['d6-C1d4', '1d6'],
    ['C2d6', '0'],
  ]) {
    assert.equal(simplifyFormula(formula), expected)
    assertDist(new DiceFormula(simplifyFormula(formula)).frequencies(), new DiceFormula(formula).frequencies(), formula)
  }
})

test('subtraction', () => {
  const roll = (formula, dice, total, options) => {
    const expected = enumerate(dice, total)
    const parsed = new DiceFormula(formula, options)
    assertDist(parsed.frequencies(), expected, formula)
    const avg = sum([...expected].map(([value, prob]) => value * prob))
    assert.ok(Math.abs(parsed.avgRoll() - avg) < 1e-12, `${formula}: average`)
  }
  roll('1d20+5-1d4', [20, 4], r => r[0] + 5 - r[1]) // Bane
  roll('d20-1', [20], r => r[0] - 1)
  roll('-1d4+d20', [4, 20], r => r[1] - r[0])
  roll('2d6-2d4-3+1', [6, 6, 4, 4], r => r[0] + r[1] - r[2] - r[3] - 2)
  roll('d6-d6', [6, 6], r => r[0] - r[1]) // not cancelled out
  roll('d8-Ad4', [8, 4, 4], r => r[0] - Math.max(r[1], r[2]))
  roll('d8-A2d4', [8, 4, 4, 4, 4], r => r[0] - Math.max(r[1] + r[2], r[3] + r[4]))
  roll('d20 \u2212 1', [20], r => r[0] - 1) // other dashes
  roll('d20\u20131', [20], r => r[0] - 1)

  // Penalties aren't doubled on a crit
  const crit = { isCritHit: true }
  roll('d8+3-d4', [8, 8, 4], r => r[0] + r[1] + 3 - r[2], crit)
  roll('d8-A2d4', [8, 8, 4, 4, 4, 4], r => r[0] + r[1] - Math.max(r[2] + r[3], r[4] + r[5]), crit)

  assert.equal(formulaError('Ad20c10%+9-1d4', { isAttackRoll: true }), '')
  assert.match(formulaError('d20-d20c10%', { isAttackRoll: true }), /can't have a crit chance/)
  assert.match(formulaError('2d6-1d4m'), /Subtracted dice aren't doubled/)
  for (const formula of ['-', '5-', '5--1', '5+-1', '5-+1', '+5', '2d-6', '-+5']) {
    assert.equal(formulaError(formula), 'Invalid dice formula', formula)
  }
})

test('attack rolls with penalties', () => {
  for (const [toHitf, bonusDice, penalty] of [['d20+5-1d4', [4], r => r[1]], ['d20+5-2', [], () => 2], ['d20+5-d20', [20], r => r[1]]]) {
    const attack = new Attack({ name: '', damagef: '1', toHitf, isCrit: true })
    for (const ac of [5, 15, 24]) {
      const outcomes = enumerate([20, ...bonusDice], r => r[0] === 20 ? 'crit' : r[0] > 1 && r[0] + 5 - penalty(r) >= ac ? 'hit' : 'miss')
      assert.ok(Math.abs(attack.probToHit(ac) - (outcomes.get('hit') ?? 0)) < 1e-12, `${toHitf} against AC ${ac}`)
      assert.ok(Math.abs(attack.probToCrit(ac) - outcomes.get('crit')) < 1e-12, `${toHitf} crits`)
    }
  }
})

test('damage never goes below 0', () => {
  const attack = new Attack({ name: '', damagef: 'd4-2', toHitf: '99' })
  assertDist(new Map([...attack.damageDist(10)].filter(([, prob]) => prob > 0)), new Map([[0, 0.5], [1, 0.25], [2, 0.25]]), 'd4-2')
  assert.equal(attack.damageAvg(10), 0.75)

  const crit = new Attack({ name: '', damagef: 'd4-3', toHitf: 'd20', isCrit: true })
  for (const ac of [5, 15]) {
    const dist = crit.damageDist(ac)
    assert.ok([...dist.keys()].every(value => value >= 0))
    assert.ok(Math.abs(sum([...dist.values()]) - 1) < 1e-12)
    assert.ok(Math.abs(crit.damageAvg(ac) - sum([...dist].map(([value, prob]) => value * prob))) < 1e-12)
  }
  const save = new Attack({ name: '', damagef: 'd4-3', toHitf: 'SAVE HALF' })
  assert.ok([...save.damageDist(10).keys()].every(value => value >= 0))
})

test('crit ranges do nothing when crits are off', () => {
  const damage = toHitf => new Attack({ name: '', damagef: '2d6', toHitf }).damageDist(15)
  assertDist(damage('d20c10%+5'), damage('d20+5'), 'crits off')
})

test('rerolls match every combination of dice', () => {
  // Each die is paired with the die that replaces it if it's rerolled
  const reroll = (max, roll, next) => roll <= max ? next : roll
  for (const [formula, dice, total] of [
    ['d20r1', [20, 20], r => reroll(1, r[0], r[1])],
    ['2d6r2', [6, 6, 6, 6], r => reroll(2, r[0], r[1]) + reroll(2, r[2], r[3])], // 2014 Great Weapon Fighting
    ['d8r2f4', [8, 8], r => Math.max(4, reroll(2, r[0], r[1]))],
    ['Ad6r2', [6, 6, 6, 6], r => Math.max(reroll(2, r[0], r[1]), reroll(2, r[2], r[3]))],
    ['A2d4r1', Array(8).fill(4), r => {
      const [a, b, c, d] = [0, 2, 4, 6].map(i => reroll(1, r[i], r[i + 1]))
      return Math.max(a + b, c + d)
    }],
  ]) {
    const expected = enumerate(dice, total)
    const actual = new DiceFormula(formula)
    assertDist(actual.frequencies(), expected, formula)
    const avg = sum([...expected].map(([value, prob]) => value * prob))
    assert.ok(Math.abs(actual.avgRoll() - avg) < 1e-12, `${formula} average`)
  }
})

test('only one d20 is rerolled with advantage or disadvantage', () => {
  for (const [mode, count, pick] of [['A', 2, Math.max], ['D', 2, Math.min], ['E', 3, Math.max]]) {
    for (const max of [1, 3]) {
      // The last d20 is the replacement. Trying every choice of which die to reroll also
      // checks that rerolling the lowest one is the best choice.
      const expected = enumerate(Array(count + 1).fill(20), r => {
        const dice = r.slice(0, count)
        const choices = dice.flatMap((roll, i) => roll <= max ? [pick(...dice.with(i, r[count]))] : [])
        return choices.length === 0 ? pick(...dice) : choices[dice.filter(roll => roll <= max).indexOf(Math.min(...dice))]
      })
      assertDist(new DiceFormula(`${mode}d20r${max}`).frequencies(), expected, `${mode}d20r${max}`)
    }
  }
})

test('a natural 1 that is rerolled can still hit or crit', () => {
  const attack = new Attack({ name: '', damagef: '1', toHitf: 'd20r1+5', isCrit: true })
  assert.ok(Math.abs(attack.probToCrit(15) - (1 / 20 + 1 / 400)) < 1e-12)
  assert.ok(Math.abs(attack.probToHit(5) - 18 * (1 / 20 + 1 / 400)) < 1e-12) // everything but 1 and 20
})

test('options can go in either order', () => {
  const frequencies = formula => new DiceFormula(formula, { isAttackRoll: true }).frequencies()
  assertDist(frequencies('Ad20c10%f3'), frequencies('Ad20f3c10%'), 'order')
  assertDist(frequencies('d20c10%r1f3'), frequencies('d20f3r1c10%'), 'order')
})

test('explains what is wrong with a formula', () => {
  for (const formula of ['2d6f3', 'A2d6', '2Ad6', '3A2d6f2', '2 + A1d6', '0d6', '2d6r2', 'A2d6r1f3', 'd20r1']) {
    assert.equal(formulaError(formula), '', formula)
  }
  for (const formula of ['2d', 'Xd6', 'A', '2d6f', '2d6r', 'd20c10', '2d6+', 'd0']) {
    assert.equal(formulaError(formula, { isAttackRoll: true }), 'Invalid dice formula', formula)
  }
  assert.equal(formulaError('Ad20c10%', { isAttackRoll: true }), '')
  assert.match(formulaError('d20c10%'), /only work in attack rolls/)
  assert.match(formulaError('2d20c10%', { isAttackRoll: true }), /single d20/)
  assert.match(formulaError('d12c10%', { isAttackRoll: true }), /single d20/)
  for (const percent of ['0', '7', '100']) {
    assert.match(formulaError(`d20c${percent}%`, { isAttackRoll: true }), /multiple of 5%/)
  }
  assert.match(formulaError('2d6f7'), /from 1 to 6/)
  assert.match(formulaError('2d6f0'), /from 1 to 6/)
  assert.match(formulaError('2d6f2f3'), /only once/)
  assert.match(formulaError('2d6r6'), /from 1 to 5/)
  assert.match(formulaError('2d6r0'), /from 1 to 5/)
  assert.match(formulaError('d2r2'), /can't use/)
  assert.equal(formulaError('d2r1'), '')
})
