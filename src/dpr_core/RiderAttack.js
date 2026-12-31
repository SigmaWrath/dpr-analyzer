import { Attack, damageRoll } from './Attack.js'
import { DiceFormula, simplifyFormula } from './DiceFormula.js'
import { addDists } from './probabilityUtils.js'

// A rider changes what happens when an attack hits, crits or misses. This prepares one for the analysis.
//   trigger:       'hit' (includes crits), 'crit' or 'miss'
//   effect:        'damage', or for misses, 'reroll' (the d20), 'bonus' (add to the roll) or 'autohit'
//   value:         the formula of the damage or bonus
//   uses:          how many times it can be used in a round, or 0 for no limit
//   isBonusAction: using it takes your bonus action
export function prepareRider({ name, trigger, effect, value, uses, isBonusAction }) {
  return {
    name,
    trigger,
    effect,
    value,
    isBonusAction,
    limit: isBonusAction ? 1 : uses || Infinity,
    bonus: effect === 'bonus' ? new DiceFormula(value, { isAttackRoll: true }).frequencies() : null,
  }
}

// An attack with riders. Riders are in order of priority.
export class RiderAttack {
  constructor({ name, damagef, toHitf, isCrit, riders }) {
    this.attack = new Attack({ name, damagef, toHitf, isCrit })
    // Riders only work with attack rolls, and some can never be used
    this.riders = this.attack.isSave ? [] : riders.filter(({ trigger }) => trigger !== 'crit' || this.attack.critDist)
    this.damages = new Map() // cache of {riders used: damage}
    this.results = new Map() // cache of {AC and available riders: outcomes}
    if (this.riders.length === 0) return

    const { die, critFaces, rest } = new DiceFormula(toHitf, { isAttackRoll: true }).splitD20()
    this.die = die
    this.rest = rest
    this.lowestCrit = this.attack.critDist ? 21 - critFaces : Infinity
  }

  // Each way the attack can go against an AC, when only some of its riders are available.
  //   isAvailable: whether each rider can be used
  // Returns [{id, probability, average, dist, formula, used: [index of each rider that was used]}]
  outcomes(ac, isAvailable) {
    if (this.riders.length === 0) return this.attack.outcomes(ac).map(outcome => ({ ...outcome, used: [] }))

    const key = `${ac}:${isAvailable.map(Number).join('')}`
    if (!this.results.has(key)) this.results.set(key, this.resolve(ac, isAvailable))
    return this.results.get(key)
  }

  resolve(ac, isAvailable) {
    const outcomes = this.rollToHit(ac, isAvailable).map(({ id, used, probability }) => {
      const damaging = []
      for (const [i, { trigger, effect }] of this.riders.entries()) {
        const isTriggered = id === 'miss' ? trigger === 'miss' : trigger === 'hit' || trigger === id
        if (effect === 'damage' && isTriggered && this.canUse(i, isAvailable, [...used, ...damaging])) damaging.push(i)
      }
      return { id, probability, used: [...used, ...damaging], ...this.damage(id, damaging) }
    })
    const order = ['miss', 'hit', 'crit']
    return outcomes.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  }

  // Each rider is used at most once per attack, and only one of them can take the bonus action
  canUse(i, isAvailable, used) {
    return isAvailable[i] && !used.includes(i)
      && !(this.riders[i].isBonusAction && used.some(other => this.riders[other].isBonusAction))
  }

  // Chances of missing, hitting and critting, after using the riders that can fix a miss
  rollToHit(ac, isAvailable) {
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

    for (const [face, faceProb] of this.die ? this.die.faces() : [[null, 1]]) {
      for (const [value, prob] of this.rest) settle(face, value + this.faceValue(face), [], faceProb * prob)
    }

    for (const [i, rider] of this.riders.entries()) {
      if (rider.trigger !== 'miss' || rider.effect === 'damage') continue
      const pending = misses
      misses = new Map()
      for (const [key, miss] of pending) {
        const { face, total, probability } = miss
        const used = [...miss.used, i]
        if (!this.canUse(i, isAvailable, miss.used) || (rider.effect === 'bonus' && !this.isWorthAdding(rider.bonus, miss, ac))) {
          add(misses, key, miss)
        } else if (rider.effect === 'autohit') {
          add(settled, `false:${used}`, { id: 'hit', used, probability })
        } else if (rider.effect === 'bonus') {
          for (const [bonus, prob] of rider.bonus) settle(face, total + bonus, used, probability * prob)
        } else if (this.die) {
          for (const [newFace, prob] of this.die.facesAfterReroll(face)) {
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

  damage(id, damaging) {
    const key = `${id}:${damaging}`
    if (!this.damages.has(key)) {
      const isCritHit = id === 'crit'
      const { damagef } = this.attack
      const formulas = [...(id === 'miss' ? [] : [damagef]), ...damaging.map(i => this.riders[i].value)]
      const rolls = formulas.map(formula => damageRoll(new DiceFormula(formula, { isCritHit })))
      this.damages.set(key, {
        average: rolls.reduce((sum, { avg }) => sum + avg, 0),
        dist: rolls.reduce((dist, roll) => addDists(dist, roll.dist), new Map([[0, 1]])),
        formula: formulas.length > 0 ? simplifyFormula(joinFormulas(formulas), { isCritHit }) : undefined,
      })
    }
    return this.damages.get(key)
  }
}

function joinFormulas(formulas) {
  return formulas.reduce((joined, formula) => joined + (/^\s*[-\u2212\u2013]/.test(formula) ? '' : '+') + formula)
}
