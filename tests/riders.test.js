import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/dpr_core/analyze.js'
import { listAttacks, riderUses, sampleRound, whatIf } from '../src/dpr_core/round.js'

const near = (actual, expected, message, margin = 1e-9) => assert.ok(Math.abs(actual - expected) < margin, `${message}: ${actual} vs ${expected}`)
const attack = (name, damagef, hitf, times, riders = [], lane = 'action') => ({ name, damagef, hitf, times, riders, lane })
const rider = (name, trigger, effect, value = '', uses = 1, isBonusAction = false) => ({ name, trigger, effect, value, uses, isBonusAction })

function run(attacks, riders, { ac = 18, laneRiders, pools, isCritFail = true } = {}) {
  return analyze({ title: '', attacks, riders, laneRiders, pools, isCritFail, acs: { min: String(ac), max: String(ac + 1), test: String(ac) } }).round
}
const average = (...args) => whatIf(run(...args)).average
const chances = (round, i, picks) => Object.fromEntries(listAttacks(round, picks)[i].outcomes.map(({ id, probability }) => [id, probability]))

test('damage on the first hit', () => {
  // At +10 against AC 18: 35% miss, 60% hit, 5% crit
  const smites = [rider('Eldritch', 'hit', 'damage', '6d8'), rider('Divine', 'hit', 'damage', '6d8+5', 1, true), rider('Lifedrinker', 'hit', 'damage', '1d6')]
  const attacks = [attack('Greatsword', '2d6f3+10', 'd20+10', 3, ['Eldritch', 'Divine', 'Lifedrinker'])]
  const options = { laneRiders: { action: ['Hex'] } }
  const riders = [...smites, rider('Hex', 'hit', 'damage', '1d6', 0)]
  const chanceOfAnyHit = 1 - 0.35 ** 3
  const expected = 3 * (0.65 * 21.5 + 0.05 * 11.5) + chanceOfAnyHit * (62.5 + (0.05 / 0.65) * 57.5)
  near(average(attacks, riders, options), expected, 'average')

  const uses = riderUses(run(attacks, riders, options))
  near(uses.Eldritch, chanceOfAnyHit, 'smites')
  near(uses.Hex, 3 * 0.65, 'hex')
})

test('damage on a crit or a miss', () => {
  near(average([attack('A', '10', 'd20+10', 2, ['Crit'])], [rider('Crit', 'crit', 'damage', '1d6')]), 13 + (1 - 0.95 ** 2) * 7, 'crit')
  near(average([attack('A', '10', 'd20+10', 2, ['Graze'])], [rider('Graze', 'miss', 'damage', '5', 0)]), 13 + 2 * 0.35 * 5, 'graze')
  near(average([attack('A', '10', 'd20+10', 2, ['Crit'])], [rider('Crit', 'crit', 'damage', '1d6')], { isCritFail: false }), 13, 'crits are off')
})

test('automatic hits', () => {
  const round = run([attack('A', '10', 'd20+10', 2, ['Boon'])], [rider('Boon', 'miss', 'autohit')])
  assert.equal(chances(round, 0).miss, 0)
  near(chances(round, 1).miss, 0.35 * 0.35, 'both have to miss')
  // If the second attack misses, then the first one must have used it
  near(chances(round, 1, { 'A#1': 'crit' }).miss, 0, 'still available after a crit')
  near(whatIf(round, { 'A#2': 'miss' }).average, 10, 'average')
})

test('rerolls', () => {
  const reroll = [rider('Reroll', 'miss', 'reroll')]
  near(chances(run([attack('A', '10', 'd20+10', 1, ['Reroll'])], reroll), 0).crit, 0.05 + 0.35 * 0.05, 'crit')
  near(chances(run([attack('A', '10', 'd20+10', 1, ['Reroll'])], reroll), 0).miss, 0.35 ** 2, 'miss')
  // Only one of the dice is rerolled
  near(chances(run([attack('A', '10', 'Ad20+10', 1, ['Reroll'])], reroll), 0).miss, 0.35 ** 3, 'advantage')
  let miss = 0
  for (let a = 1; a <= 20; a++) for (let b = 1; b <= 20; b++) for (let c = 1; c <= 20; c++) {
    if (Math.min(a, b) < 8 && Math.min(Math.max(a, b), c) < 8) miss += 1 / 8000
  }
  near(chances(run([attack('A', '10', 'Dd20+10', 1, ['Reroll'])], reroll), 0).miss, miss, 'disadvantage')
})

test('a bonus is only used when it will probably help', () => {
  const favored = [rider('Favored', 'miss', 'bonus', '2d4')]
  // At +10 against AC 18, an 8 hits. Rolling 3 to 7 misses by 5 or less, so it's used then.
  const chanceOfAtLeast = needed => [2, 3, 4, 5, 6, 7, 8].reduce((sum, roll) => sum + (roll >= needed ? (4 - Math.abs(roll - 5)) / 16 : 0), 0)
  const fixed = [1, 2, 3, 4, 5].reduce((sum, needed) => sum + chanceOfAtLeast(needed) / 20, 0)
  const round = run([attack('A', '10', 'd20+10', 1, ['Favored'])], favored)
  near(riderUses(round).Favored, 0.25, 'uses')
  near(chances(round, 0).miss, 0.35 - fixed, 'miss')

  // Exactly 50% isn't enough, and a natural 1 can't be fixed when crits are on
  const coin = [rider('Coin', 'miss', 'bonus', '1d2')]
  near(riderUses(run([attack('A', '1', 'd20+10', 1, ['Coin'])], coin)).Coin, 0.05, 'over 50%')
  const nat1 = [attack('A', '1', 'd20+16', 1, ['Favored'])]
  assert.equal(riderUses(run(nat1, favored)).Favored, undefined)
  near(riderUses(run(nat1, favored, { isCritFail: false })).Favored, 0.05, 'without crits')
})

test('riders higher in the stack go first', () => {
  const riders = [rider('Boon', 'miss', 'autohit'), rider('Reroll', 'miss', 'reroll')]
  assert.deepEqual(Object.keys(riderUses(run([attack('A', '1', 'd20+10', 1, ['Boon', 'Reroll'])], riders))), ['Boon'])
  const rerollFirst = riderUses(run([attack('A', '1', 'd20+10', 1, ['Reroll', 'Boon'])], riders))
  near(rerollFirst.Reroll, 0.35, 'reroll')
  near(rerollFirst.Boon, 0.35 ** 2, 'boon')
})

test('there is only one bonus action', () => {
  const riders = [rider('Smite', 'hit', 'damage', '100', 1, true), rider('Other smite', 'hit', 'damage', '1000', 1, true)]
  // The first hit takes the bonus action, so the bonus attack only happens after a miss
  const attacks = [attack('Offhand', '10', 'd20+10', 1, [], 'bonus'), attack('Main', '10', 'd20+10', 1, ['Smite', 'Other smite'])]
  const round = run(attacks, riders)
  assert.deepEqual(listAttacks(round).map(({ id }) => id), ['Main#1', 'Offhand#1'])
  near(chances(round, 1).skipped, 0.65, 'skipped')
  near(whatIf(round).average, 0.65 * 110 + 0.35 * 0.65 * 10, 'average')

  // Bonus action attacks can't use bonus action riders, and nothing can afterwards
  near(average([attack('Offhand', '10', 'd20+10', 1, ['Smite'], 'bonus')], riders), 6.5, 'bonus attack')
  near(average([attack('Offhand', '10', 'd20+10', 1, [], 'bonus'), attack('Later', '10', 'd20+10', 1, ['Smite'], 'other')], riders), 13, 'later attack')
})

test('riders are shared between attacks, but not used by saving throws', () => {
  const riders = [rider('Sneak Attack', 'hit', 'damage', '10d6')]
  const attacks = [attack('A', '1', '99', 1, ['Sneak Attack']), attack('B', '1', '99', 1, ['Sneak Attack']), attack('Fireball', '8d6', 'SAVE', 1, ['Sneak Attack'])]
  near(average(attacks, riders), 1 + 1 + 35 + 14, 'average')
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

// Rolls actual dice, without using any of the engine
function playRound(attacks, riders, pools, ac, random) {
  const die = sides => Math.floor(random() * sides) + 1
  const roll = ([count, sides, flat], double = false) => {
    let sum = flat
    for (let i = 0; i < count * (double ? 2 : 1); i++) sum += die(sides)
    return sum
  }
  const left = Object.fromEntries(riders.map(({ name, uses }) => [name, uses || Infinity]))
  const slots = Object.fromEntries(pools.map(({ name, tiers }) => [name, tiers.map(({ uses }) => uses)]))
  let bonusAction = 'free'
  let advantage = false
  let prone = false
  let damage = 0
  for (const lane of ['action', 'bonus', 'other']) {
    for (const { dice, toHit, mode, isSave, isHalf, times, prone: proneType, riders: names } of attacks.filter(a => a.lane === lane)) {
      for (let i = 0; i < times; i++) {
        if (lane === 'bonus') {
          if (bonusAction === 'rider') continue
          bonusAction = 'attack'
        }
        const usedPools = new Set()
        // The dice of the best option that's left, or null
        const find = r => {
          if (r.isBonusAction && bonusAction !== 'free') return null
          if (!r.pool) return left[r.name] > 0 ? r.dice : null
          if (usedPools.has(r.pool)) return null
          const tier = slots[r.pool].findIndex((count, t) => count > 0 && r.tierDice[t])
          return tier === -1 ? null : r.tierDice[tier]
        }
        const spend = r => {
          if (r.pool) {
            slots[r.pool][slots[r.pool].findIndex((count, t) => count > 0 && r.tierDice[t])]--
            usedPools.add(r.pool)
          } else left[r.name]--
          if (r.isBonusAction) bonusAction = 'rider'
        }
        const stack = names.map(name => riders.find(r => r.name === name))
        let results
        let isCrit = false
        if (isSave) {
          let failed = random() < 0.5
          for (const r of stack) {
            if (failed || r.trigger !== 'success' || r.effect !== 'reroll' || !find(r)) continue
            spend(r)
            failed = random() < 0.5
          }
          if (failed) damage += roll(dice)
          else if (isHalf) damage += Math.floor(roll(dice) / 2)
          results = [failed ? 'fail' : 'success']
        } else {
          const good = mode === 'A' || advantage || (prone && proneType === 'melee')
          const bad = mode === 'D' || (prone && proneType === 'ranged')
          advantage = false
          const d20s = good === bad ? [die(20)] : [die(20), die(20)]
          const natural = () => good && !bad ? Math.max(...d20s) : Math.min(...d20s)
          let extra = 0
          let isForced = false
          const hits = () => isForced || (natural() !== 1 && (natural() === 20 || natural() + toHit + extra >= ac))
          for (const r of stack) {
            const bonus = find(r)
            if (hits() || r.trigger !== 'miss' || r.effect === 'damage' || !bonus) continue
            if (r.effect === 'autohit') isForced = true
            if (r.effect === 'reroll') d20s[d20s.indexOf(Math.min(...d20s))] = die(20)
            if (r.effect === 'bonus') {
              const needed = ac - natural() - toHit - extra
              if (natural() === 1 || (bonus[1] - needed + 1) / bonus[1] <= 0.5) continue // these are all one die
              extra += roll(bonus)
            }
            spend(r)
          }
          isCrit = natural() === 20 && !isForced
          if (hits()) damage += roll(dice, isCrit)
          results = !hits() ? ['miss'] : isCrit ? ['hit', 'crit'] : ['hit']
        }
        for (const r of stack) {
          const value = find(r)
          if (r.effect !== 'damage' || !results.includes(r.trigger) || !value) continue
          if (value === 'none' && (r.condition === 'prone' ? prone : advantage)) continue
          spend(r)
          const failed = !r.save || random() < 0.5
          if (value !== 'none') {
            if (r.condition || !r.save) damage += roll(value, isCrit)
            else if (failed) damage += roll(value)
            else if (r.save === 'SAVE HALF') damage += Math.floor(roll(value) / 2)
          }
          if (r.condition === 'prone' && failed) prone = true
          if (r.condition === 'next' && failed) advantage = true
        }
      }
    }
  }
  return damage
}

test('matches rounds that are rolled with dice', () => {
  const random = seededRandom(7)
  const pick = list => list[Math.floor(random() * list.length)]
  const text = dice => dice === 'none' ? '' : `${dice[0]}d${dice[1]}+${dice[2]}`
  const rolls = 5000
  for (let build = 0; build < 40; build++) {
    const pools = [{ name: 'Slots', tiers: [{ name: 'high', uses: pick([1, 2]) }, { name: 'low', uses: pick([1, 2]) }] }]
    let hasReroll = false // rerolling twice with disadvantage is an estimate
    const riders = Array.from({ length: 5 }, (_, i) => {
      const trigger = pick(['hit', 'hit', 'hit', 'crit', 'miss', 'miss', 'miss', 'fail', 'success'])
      let effect = trigger === 'miss' ? pick(['reroll', 'bonus', 'autohit', 'damage']) : trigger === 'success' ? pick(['reroll', 'damage']) : 'damage'
      if (effect === 'reroll' && hasReroll) effect = 'damage'
      if (effect === 'reroll') hasReroll = true
      const isBonusAction = random() < 0.3
      // Two riders giving advantage from saving throws is the only case that the dice roller can't tell apart
      const condition = effect === 'damage' && trigger !== 'fail' && trigger !== 'success' ? pick(['', 'next', 'prone']) : effect === 'damage' ? pick(['', 'prone']) : ''
      const save = effect === 'damage' ? pick(['', 'SAVE', 'SAVE HALF']) : ''
      const roll = () => condition && random() < 0.4 ? 'none' : effect === 'bonus' ? [1, pick([4, 6, 10]), 0] : [pick([1, 2]), 6, pick([0, 4])]
      const dice = roll()
      const pool = random() < 0.4 ? 'Slots' : null
      const tierDice = [roll(), random() < 0.7 ? roll() : null]
      const values = Object.fromEntries(['high', 'low'].map((tier, t) => [tier, tierDice[t] ? text(tierDice[t]) : '']))
      if (condition && !tierDice[1]) tierDice[1] = 'none' // riders with a condition work without a formula
      return { ...rider(`R${i}`, trigger, effect, effect === 'reroll' || effect === 'autohit' ? '' : text(dice), isBonusAction ? 1 : pick([0, 1, 1, 2]), isBonusAction), dice, condition, save, pool, values, tierDice }
    })
    for (const r of riders) if (r.effect === 'reroll' || r.effect === 'autohit') r.tierDice = [[0, 1, 0], [0, 1, 0]]
    const attacks = Array.from({ length: 4 }, (_, i) => {
      const dice = [pick([1, 2]), 8, 3]
      const toHit = pick([3, 6, 9])
      const mode = pick(['', '', 'A', 'D'])
      const isSave = random() < 0.25
      const isHalf = random() < 0.5
      const lane = pick(['action', 'action', 'bonus', 'other'])
      const names = riders.map(({ name }) => name).filter(() => random() < 0.6).sort(() => random() - 0.5)
      const hitf = isSave ? (isHalf ? 'SAVE HALF' : 'SAVE') : `${mode}d20+${toHit}`
      return { ...attack(`A${i}`, text(dice), hitf, pick([1, 2]), names, lane), prone: pick(['melee', 'ranged', 'none']), dice, toHit, mode, isSave, isHalf }
    })
    const ac = pick([12, 16, 20])
    const round = run(attacks, riders, { ac, pools })
    const { average, dist } = whatIf(round)
    near([...dist.values()].reduce((a, b) => a + b, 0), 1, 'adds up to 1')
    // Averages of half damage aren't rounded down, but rolls are
    const distAverage = [...dist].reduce((sum, [damage, prob]) => sum + damage * prob, 0)
    assert.ok(average >= distAverage - 1e-9 && average <= distAverage + 8, 'average')

    const sampled = { dice: [0, 0], engine: [0, 0] }
    for (let i = 0; i < rolls; i++) {
      for (const [source, damage] of [['dice', playRound(attacks, riders, pools, ac, random)], ['engine', i < 2000 ? sampleRound(round, {}, random).total : null]]) {
        if (damage === null) continue
        assert.ok(dist.get(damage) > 0, `${damage} is possible`)
        sampled[source][0] += damage
        sampled[source][1]++
      }
    }
    let variance = 0
    for (const [damage, prob] of dist) variance += prob * (damage - distAverage) ** 2
    for (const [source, [sum, count]] of Object.entries(sampled)) {
      near(sum / count, distAverage, `${source}, build ${build}`, 5 * Math.sqrt(variance / count) + 1e-9)
    }
  }
})

test('every combination of outcomes adds up to the whole build', () => {
  const riders = [rider('Boon', 'miss', 'autohit'), rider('Smite', 'hit', 'damage', '2d8', 1, true), rider('Graze', 'miss', 'damage', '4', 0)]
  const attacks = [attack('A', '1d8', 'd20+7', 2, ['Boon', 'Smite', 'Graze']), attack('B', '1d6', 'd20+7', 1, ['Boon'], 'bonus')]
  const round = run(attacks, riders)
  const whole = whatIf(round)
  const outcomes = ['miss', 'hit', 'crit', 'skipped']
  let chance = 0
  let sum = 0
  for (const a of outcomes) for (const b of outcomes) for (const c of outcomes) {
    const picks = { 'A#1': a, 'A#2': b, 'B#1': c }
    const { probability, average } = whatIf(round, picks)
    chance += probability
    sum += probability * average
    // Picking one at a time gives the same chance as picking them all at once
    if (probability > 0) near(chances(round, 0)[a] * chances(round, 1, { 'A#1': a })[b] * chances(round, 2, { 'A#1': a, 'A#2': b })[c], probability, 'chance')
    if (probability > 0) assert.equal(sampleRound(round, picks).results['B#1'].outcome, c)
  }
  near(chance, 1, 'chances')
  near(sum, whole.average, 'average')
})

test('formulas include the riders that are always used', () => {
  const riders = [rider('Smite', 'hit', 'damage', '2d8'), rider('Hex', 'hit', 'damage', '1d6', 0), rider('Penalty', 'hit', 'damage', '-1', 0)]
  const list = listAttacks(run([attack('A', '1d8+4', 'd20+7', 2, ['Smite', 'Hex', 'Penalty'])], riders))
  assert.equal(list[0].outcomes[1].formula, '3d8+1d6+3')
  assert.equal(list[0].outcomes[2].formula, '6d8+2d6+3')
  assert.equal(list[1].outcomes[1].formula, undefined) // the smite might be used up
})

test('big rounds are still fast', () => {
  const riders = Array.from({ length: 6 }, (_, i) => rider(`R${i}`, i % 2 ? 'miss' : 'hit', i % 2 ? 'reroll' : 'damage', '4d8', 2))
  const attacks = [attack('A', '1d10+3d8', 'd20+9', 12, riders.map(({ name }) => name))]
  const start = performance.now()
  analyze({ title: '', attacks, riders, acs: { min: '10', max: '25', test: '18' }, isCritFail: true })
  assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`)
})

const vex = { ...rider('Vex', 'hit', 'damage', '', 0), condition: 'next' }
const topple = { ...rider('Topple', 'hit', 'damage', '', 0), condition: 'prone' }

test('advantage on the next attack', () => {
  // 65% to hit, or 87.75% with advantage
  const round = run([attack('A', '10', 'd20+10', 3, ['Vex'])], [vex], { isCritFail: false })
  const second = 0.65 * 0.8775 + 0.35 * 0.65
  near(chances(round, 1).hit, second, 'second')
  near(chances(round, 2).hit, second * 0.8775 + (1 - second) * 0.65, 'third')
  near(chances(round, 2, { 'A#1': 'hit', 'A#2': 'miss' }).hit, 0.65, 'used up by a miss')

  // It cancels out disadvantage, and doesn't do anything to an attack with advantage or a saving throw
  const next = hitf => chances(run([attack('A', '1', '99', 1, ['Vex']), attack('B', '1', hitf, 1)], [vex], { isCritFail: false }), 1)
  near(next('Dd20+10').hit, 0.65, 'disadvantage')
  near(next('Ad20+10').hit, 0.8775, 'advantage')
  near(next('Ed20+10').hit, 1 - 0.35 ** 3, 'elven accuracy')
  near(next('SAVE').fail, 0.5, 'save')
  const waits = run([attack('A', '1', '99', 1, ['Vex']), attack('Save', '1', 'SAVE', 1), attack('B', '1', 'd20+10', 1)], [vex], { isCritFail: false })
  near(chances(waits, 2).hit, 0.8775, 'after a save')
})

test('prone lasts, and depends on the attack', () => {
  const after = (prone, lane = 'action') => {
    const attacks = [attack('A', '1', '99', 1, ['Topple']), attack('Miss', '1', 'd20-50', 1), { ...attack('B', '1', 'd20+10', 1, [], lane), prone }]
    return chances(run(attacks, [topple], { isCritFail: false }), 2).hit
  }
  near(after('melee'), 0.8775, 'melee')
  near(after('ranged'), 0.65 ** 2, 'ranged')
  near(after('none'), 0.65, 'none')
  near(after(undefined), 0.8775, 'default')
  near(after(undefined, 'other'), 0.65, 'default in the other lane')
  const saved = run([attack('A', '1', '99', 1, ['Topple']), attack('B', '1', 'd20+10', 1)], [{ ...topple, save: 'SAVE' }], { isCritFail: false })
  near(chances(saved, 1).hit, (0.8775 + 0.65) / 2, 'with a save')
})

test('pools use the highest tier first', () => {
  // 2014 Divine Smite with two 4th level slots and three 3rd level slots
  const pools = [{ name: 'Slots', tiers: [{ name: '4th', uses: 2 }, { name: '3rd', uses: 3 }] }]
  const smite = { ...rider('Smite', 'hit', 'damage'), pool: 'Slots', values: { '4th': '5d8', '3rd': '4d8' } }
  const round = run([attack('Sword', '10', 'd20+10', 4, ['Smite'])], [smite], { pools, isCritFail: false })
  let expected = 0
  for (let hits = 0; hits <= 4; hits++) {
    const ways = [1, 4, 6, 4, 1][hits]
    expected += ways * 0.65 ** hits * 0.35 ** (4 - hits) * (10 * hits + 22.5 * Math.min(hits, 2) + 18 * Math.max(hits - 2, 0))
  }
  near(whatIf(round).average, expected, 'average')

  // Another smite with only a formula for one of the tiers
  const other = { ...rider('Other', 'hit', 'damage'), pool: 'Slots', values: { '4th': '', '3rd': '100' } }
  near(average([attack('Sword', '10', '99', 5, ['Other'])], [other], { pools }), 350, 'one tier')
})

test('superiority dice are shared, with one maneuver per attack', () => {
  const pools = [{ name: 'Dice', tiers: [{ name: '', uses: 2 }] }]
  const maneuver = (...args) => ({ ...rider(...args), pool: 'Dice', values: { '': '1d8' } })
  const precision = maneuver('Precision', 'miss', 'bonus')
  const trip = { ...maneuver('Trip', 'hit', 'damage'), condition: 'prone', save: 'SAVE' }
  const menacing = maneuver('Menacing', 'hit', 'damage')
  near(average([attack('A', '10', '99', 3, ['Trip', 'Menacing'])], [trip, menacing], { pools }), 30 + 2 * 4.5, 'one per attack')
  const uses = riderUses(run([attack('A', '10', 'd20+10', 3, ['Precision', 'Trip'])], [precision, trip], { pools }))
  assert.ok(uses.Precision > 0 && uses.Precision + uses.Trip <= 2)
  // A hit that needed Precision Attack can't also be a trip
  const both = run([attack('A', '10', 'd20+10', 1, ['Precision', 'Trip'])], [precision, trip], { pools, isCritFail: false })
  near(riderUses(both).Trip, 0.65, 'only natural hits')
})

test('riders with saving throws', () => {
  const save = (type, trigger = 'hit') => ({ ...rider('Save', trigger, 'damage', '10'), save: type })
  near(average([attack('A', '1', '99', 1, ['Save'])], [save('SAVE')]), 6, 'none')
  near(average([attack('A', '1', '99', 1, ['Save'])], [save('SAVE HALF')]), 8.5, 'half')
  // It isn't part of the attack, so it isn't doubled on a crit
  near(whatIf(run([attack('A', '1', 'd20', 1, ['Save'])], [{ ...save('SAVE'), value: '1d1+9' }]), { 'A#1': 'crit' }).average, 6, 'crit')

  // Attacks with a saving throw have their own triggers
  const fireball = attack('Fireball', '20', 'SAVE HALF', 1, ['Fail', 'Reroll', 'Hit'])
  const riders = [rider('Fail', 'fail', 'damage', '4'), rider('Reroll', 'success', 'reroll'), rider('Hit', 'hit', 'damage', '1000')]
  near(average([fireball], riders), 0.75 * 24 + 0.25 * 10, 'fireball')
})
