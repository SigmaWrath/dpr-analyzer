import { Attack, damageRoll, SAVE_FAIL_CHANCE } from './Attack.js'
import { DiceFormula, simplifyFormula } from './DiceFormula.js'
import { addDists, halveDist, scaleDist, superpositionDists } from './probabilityUtils.js'

// What a rider can do for each way that an attack can go. Hits include crits.
// The last two are for attacks with a saving throw.
export const EFFECTS = {
  hit: ['damage'],
  crit: ['damage'],
  miss: ['reroll', 'bonus', 'autohit', 'damage'],
  fail: ['damage'],
  success: ['reroll', 'damage'],
}

export const isSaveTrigger = trigger => trigger === 'fail' || trigger === 'success'

// Prepare riders for the analysis. A rider changes what happens when an attack goes a certain way.
//   trigger:       'hit', 'crit', 'miss', 'fail' or 'success'
//   effect:        'damage', 'reroll' (the d20 or the save), 'bonus' (add to the roll) or 'autohit'
//   value:         the formula of the damage or bonus. Damage can be empty if there's a condition.
//   condition:     what else 'damage' riders do: 'next' (advantage on the next attack), 'prone' or ''
//   save:          whether the target gets a saving throw against the condition, or against the damage if there isn't one:
//                  '', 'SAVE' or 'SAVE HALF'
//   uses:          how many times it can be used in a round, or 0 for no limit
//   isBonusAction: using it takes your bonus action
//   pool:          the name of the pool that it uses instead of having its own uses, or null
//   values:        {tier: formula} for riders with a pool. Tiers without a formula can't be used.
//
// A pool is something that riders share, like superiority dice or spell slots: {name, tiers: [{name, uses}]}
// Higher tiers are used first. An attack can only use a pool once.
//
// Returns a Map of {name: rider}. Each rider has options for how it can be used, from first to last.
export function prepareRiders(riders, pools) {
  const resources = new Map(pools.map(({ name, tiers }) => [name, tiers.map(tier => ({ tier: tier.name, limit: tier.uses }))]))

  return new Map(riders.map(rider => {
    const { name, trigger, effect, value, values = {}, condition = '', save = '', uses, isBonusAction } = rider
    const pool = resources.has(rider.pool) ? rider.pool : null
    const limit = isBonusAction ? 1 : uses || Infinity
    const options = pool === null
      ? [{ value, resource: { limit } }]
      : resources.get(pool)
        .map(resource => ({ value: values[resource.tier] ?? '', resource }))
        .filter(option => option.value !== '' || !needsFormula(rider))
    return [name, {
      name,
      trigger,
      effect,
      condition: effect === 'damage' ? condition : '',
      save: effect === 'damage' ? save : '',
      isBonusAction,
      pool,
      options: options.map(option => ({
        ...option,
        bonus: effect === 'bonus' ? new DiceFormula(option.value, { isAttackRoll: true }).frequencies() : null,
      })),
    }]
  }))
}

// Whether a rider doesn't do anything without a formula
export const needsFormula = ({ effect, condition }) => effect === 'bonus' || (effect === 'damage' && !condition)

// An attack with riders. Riders are in order of priority.
export class RiderAttack {
  constructor({ name, damagef, toHitf, isCrit, riders }) {
    this.attack = new Attack({ name, damagef, toHitf, isCrit })
    const { isSave, critDist } = this.attack
    // Leave out riders that can never be used
    this.riders = riders.filter(({ trigger }) => isSaveTrigger(trigger) === isSave && (trigger !== 'crit' || critDist))
    this.die = null
    this.damages = new Map() // cache of {riders used: damage}
    this.results = new Map() // cache of {AC and situation: outcomes}
    if (isSave) return

    const { die, critFaces, rest } = new DiceFormula(toHitf, { isAttackRoll: true }).splitD20()
    this.die = die
    this.rest = rest
    this.lowestCrit = critDist ? 21 - critFaces : Infinity
  }

  // Each way the attack can go against an AC, in a certain situation:
  //   choices:   which of its options each rider can use, or -1 if it can't be used
  //   advantage: extra sources of advantage (1) and disadvantage (-1)
  //   isProne:   whether the target is already prone
  // Returns [{id, probability, average, dist, formula, used: [index of each rider that was used], givesAdvantage, knocksProne}]
  outcomes(ac, { choices, advantage, isProne }) {
    if (this.riders.length === 0 && (advantage.length === 0 || !this.die)) {
      return this.attack.outcomes(ac).map(outcome => ({ ...outcome, used: [] }))
    }
    const key = `${ac}:${choices}:${advantage}:${isProne}`
    if (!this.results.has(key)) this.results.set(key, this.resolve(ac, { choices, advantage, isProne }))
    return this.results.get(key)
  }

  resolve(ac, { choices, advantage, isProne }) {
    const rolls = this.attack.isSave ? this.rollSave(choices) : this.rollToHit(ac, choices, this.die?.withAdvantage(advantage))
    const order = ['miss', 'hit', 'crit', 'fail', 'success']
    return rolls
      .flatMap(roll => this.useDamageRiders(roll, choices, isProne).map(({ damaging, ...outcome }) => ({
        ...outcome,
        ...this.damage(roll.id, damaging, choices),
      })))
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  }

  // Each rider and pool is used at most once per attack, and only one rider can take the bonus action
  canUse(i, choices, used) {
    const { isBonusAction, pool } = this.riders[i]
    return choices[i] !== -1 && !used.some(other => other === i
      || (isBonusAction && this.riders[other].isBonusAction)
      || (pool !== null && this.riders[other].pool === pool))
  }

  // Use every rider that deals damage or causes a condition.
  // This can go in several ways, since the target might get a saving throw against a condition.
  useDamageRiders({ id, used, probability }, choices, isProne) {
    let ways = [{ id, used, probability, damaging: [], givesAdvantage: false, knocksProne: false }]
    for (const [i, rider] of this.riders.entries()) {
      const { trigger, effect, condition, save, options } = rider
      const isTriggered = trigger === id || (trigger === 'hit' && id === 'crit')
      if (effect !== 'damage' || !isTriggered) continue
      const hasDamage = options[choices[i]]?.value !== ''
      ways = ways.flatMap(way => {
        // Don't waste riders on a condition that the target already has
        const isPointless = !hasDamage && (condition === 'prone' ? isProne || way.knocksProne : way.givesAdvantage)
        if (isPointless || !this.canUse(i, choices, way.used)) return [way]

        const after = { ...way, used: [...way.used, i], damaging: hasDamage ? [...way.damaging, i] : way.damaging }
        if (!condition) return [after]
        const affected = { ...after, ...(condition === 'prone' ? { knocksProne: true } : { givesAdvantage: true }) }
        if (!save) return [affected]
        return [
          { ...affected, probability: way.probability * SAVE_FAIL_CHANCE },
          { ...after, probability: way.probability * (1 - SAVE_FAIL_CHANCE) },
        ]
      })
    }
    return ways
  }

  // Chances of the target failing or succeeding its save, after using the riders that make it reroll
  rollSave(choices) {
    const rolls = [{ id: 'fail', used: [], probability: SAVE_FAIL_CHANCE }]
    let success = { id: 'success', used: [], probability: 1 - SAVE_FAIL_CHANCE }
    for (const [i, { effect }] of this.riders.entries()) {
      if (effect !== 'reroll' || !this.canUse(i, choices, success.used)) continue
      const used = [...success.used, i]
      rolls.push({ id: 'fail', used, probability: success.probability * SAVE_FAIL_CHANCE })
      success = { id: 'success', used, probability: success.probability * (1 - SAVE_FAIL_CHANCE) }
    }
    return [...rolls, success]
  }

  // Chances of missing, hitting and critting, after using the riders that can fix a miss.
  // Only the die that counts is tracked, so several rerolls of the same roll with disadvantage are an estimate.
  rollToHit(ac, choices, die) {
    const settled = new Map()
    let misses = new Map()
    const add = (map, key, entry) => {
      if (map.has(key)) map.get(key).probability += entry.probability
      else map.set(key, entry)
    }
    const settle = (face, total, used, probability) => {
      const isCrit = face !== null && (face === 20 || total >= ac) && face >= this.lowestCrit
      const isHit = isCrit || (total >= ac && !this.isNatural1(face))
      if (isHit) add(settled, `${isCrit}:${used}`, { id: isCrit ? 'crit' : 'hit', used, probability })
      else add(misses, `${face}:${total}:${used}`, { face, total, used, probability })
    }

    for (const [face, faceProb] of die ? die.faces() : [[null, 1]]) {
      for (const [value, prob] of this.rest) settle(face, value + this.faceValue(face), [], faceProb * prob)
    }

    for (const [i, rider] of this.riders.entries()) {
      if (rider.trigger !== 'miss' || rider.effect === 'damage' || choices[i] === -1) continue
      const { bonus: bonusDist } = rider.options[choices[i]]
      const pending = misses
      misses = new Map()
      for (const [key, miss] of pending) {
        const { face, total, probability } = miss
        const used = [...miss.used, i]
        if (!this.canUse(i, choices, miss.used) || (rider.effect === 'bonus' && !this.isWorthAdding(bonusDist, miss, ac))) {
          add(misses, key, miss)
        } else if (rider.effect === 'autohit') {
          add(settled, `false:${used}`, { id: 'hit', used, probability })
        } else if (rider.effect === 'bonus') {
          for (const [bonus, prob] of bonusDist) settle(face, total + bonus, used, probability * prob)
        } else if (die) {
          for (const [newFace, prob] of die.facesAfterReroll(face)) {
            settle(newFace, total - this.faceValue(face) + this.faceValue(newFace), used, probability * prob)
          }
        } else {
          for (const [newTotal, prob] of this.rest) settle(null, newTotal, used, probability * prob)
        }
      }
    }

    // What's left of the misses doesn't depend on the roll anymore
    for (const { used, probability } of misses.values()) add(settled, `miss:${used}`, { id: 'miss', used, probability })
    return [...settled.values()].filter(({ probability }) => probability > 1e-12)
  }

  faceValue(face) {
    return face === null ? 0 : Math.max(face, this.die.floor)
  }

  // When crits are on, a natural 1 always misses, no matter what's added to it
  isNatural1(face) {
    return face === 1 && this.lowestCrit !== Infinity
  }

  // You know the target's AC, so a bonus is only used if it will probably turn the miss into a hit
  isWorthAdding(bonusDist, { face, total }, ac) {
    if (this.isNatural1(face)) return false
    let chance = 0
    for (const [bonus, prob] of bonusDist) {
      if (total + bonus >= ac) chance += prob
    }
    return chance > 0.5 + 1e-9
  }

  // The damage of the attack and its riders
  damage(id, damaging, choices) {
    const key = `${id}:${damaging.map(i => `${i}.${choices[i]}`)}`
    if (!this.damages.has(key)) {
      const isCritHit = id === 'crit'
      const { damagef, isHalfOnSave } = this.attack
      const parts = [] // {formula, isCritHit, onSave: what's left of it when the target succeeds, saveChance}
      if (id !== 'miss' && id !== 'success') parts.push({ formula: damagef, isCritHit })
      if (id === 'success' && isHalfOnSave) parts.push({ formula: damagef, onSave: 'half', saveChance: 1 })
      for (const i of damaging) {
        const { condition, save, options } = this.riders[i]
        const formula = options[choices[i]].value
        // Damage with its own saving throw isn't part of the attack, so it isn't doubled on a crit
        if (save && !condition) parts.push({ formula, onSave: save === 'SAVE HALF' ? 'half' : 'none', saveChance: 1 - SAVE_FAIL_CHANCE })
        else parts.push({ formula, isCritHit })
      }
      const rolls = parts.map(rollPart)
      const hasOneFormula = parts.length > 0 && !parts.some(({ onSave }) => onSave)
      this.damages.set(key, {
        average: rolls.reduce((sum, { avg }) => sum + avg, 0),
        dist: rolls.reduce((dist, roll) => addDists(dist, roll.dist), new Map([[0, 1]])),
        formula: hasOneFormula ? simplifyFormula(joinFormulas(parts.map(({ formula }) => formula)), { isCritHit }) : undefined,
      })
    }
    return this.damages.get(key)
  }
}

function rollPart({ formula, isCritHit = false, onSave, saveChance = 0 }) {
  const { avg, dist } = damageRoll(new DiceFormula(formula, { isCritHit }))
  if (!onSave) return { avg, dist }
  const isHalf = onSave === 'half'
  const saved = isHalf ? halveDist(dist) : new Map([[0, 1]])
  return {
    avg: avg * (1 - saveChance) + (isHalf ? avg / 2 : 0) * saveChance,
    dist: saveChance === 1 ? saved : superpositionDists(scaleDist(dist, 1 - saveChance), scaleDist(saved, saveChance)),
  }
}

function joinFormulas(formulas) {
  return formulas.reduce((joined, formula) => joined + (/^\s*[-\u2212\u2013]/.test(formula) ? '' : '+') + formula)
}
