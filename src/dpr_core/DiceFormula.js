import { Die } from './Die.js'
import { addConstant, addDists } from './probabilityUtils.js'

const DICE_TERM = /^(\d*|[ADE])d(\d+)$/
const CONSTANT_TERM = /^\d+$/

// A sum of dice and constants, like "Ad20+2d4+5"
export class DiceFormula {
  constructor(formula, { isCritHit = false } = {}) {
    this.formula = formula
    this.isCritHit = isCritHit // crit hits roll all the dice twice
    this.constant = 0

    const groups = new Map() // {"A20": {die, count}}, so that like dice are grouped together
    for (const rawTerm of formula.split('+')) {
      const term = rawTerm.trim()
      const diceMatch = term.match(DICE_TERM)

      if (diceMatch) {
        const [, prefix, sides] = diceMatch
        const mode = /[ADE]/.test(prefix) ? prefix : ''
        const count = mode || prefix === '' ? 1 : Number(prefix)
        const key = mode + Number(sides)
        if (!groups.has(key)) {
          groups.set(key, { die: new Die(Number(sides), mode), count: 0 })
        }
        groups.get(key).count += count
      } else if (CONSTANT_TERM.test(term)) {
        this.constant += Number(term)
      } else {
        throw new Error(`Invalid term "${term}" in dice formula "${formula}"`)
      }
    }
    this.groups = [...groups.values()].filter(group => group.count > 0)
  }

  // The die that can roll a natural 1 or 20, if the formula has one
  d20() {
    return this.groups.find(({ die }) => die.sides === 20)?.die ?? null
  }

  // Average value of the formula
  avgRoll() {
    let diceAvg = 0
    for (const { die, count } of this.groups) {
      diceAvg += die.avg() * count
    }
    return (this.isCritHit ? 2 * diceAvg : diceAvg) + this.constant
  }

  // Probability distribution of the formula.
  // With excludeNaturals, outcomes where the d20 rolls a natural 1 or 20 are left out,
  // so the probabilities add up to less than 1.
  frequencies({ excludeNaturals = false } = {}) {
    const naturalDie = excludeNaturals ? this.d20() : null
    let naturalsExcluded = false
    let result = new Map([[0, 1]])

    for (const { die, count } of this.groups) {
      for (let i = 0; i < count; i++) {
        const dist = die.distribution()
        if (die === naturalDie && !naturalsExcluded) {
          dist.delete(1)
          dist.delete(20)
          naturalsExcluded = true
        }
        result = addDists(result, dist)
      }
    }

    if (this.isCritHit) {
      result = addDists(result, result)
    }
    return addConstant(result, this.constant)
  }
}
