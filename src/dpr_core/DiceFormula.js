import { Die } from './Die.js'
import { addConstant, addDists, negateDist } from './probabilityUtils.js'

// [C][count][mode][set size]d[sides][options], like "2d6", "Ad20c10%", "2Ad6", "A2d6f3", "d20r1", "2d6m" or "C1d8".
// C is for dice that are only rolled on a critical hit.
const DICE_TERM = /^(C?)(\d*)(?:([ADE])(\d*))?d(\d+)((?:[fr]\d+|c\d+%|m)*)$/
const CONSTANT_TERM = /^\d+$/

// Dice and constants that are added or subtracted, like "Ad20+2d4+5" or "d20+5-1d4".
// Throws an error with a user-friendly message if the formula isn't valid.
export class DiceFormula {
  constructor(formula, { isCritHit = false, isAttackRoll = false } = {}) {
    this.formula = formula
    this.isCritHit = isCritHit // crit hits roll the dice twice, unless they use m
    this.constant = 0

    const groups = new Map() // {term without its count: {die, count, isSubtracted, isSet, isCritOnly, isCritMaxed, critFaces}}, so that like dice are grouped together
    for (const { term, isSubtracted } of splitTerms(formula)) {
      if (CONSTANT_TERM.test(term)) {
        this.constant += isSubtracted ? -Number(term) : Number(term)
        continue
      }
      const { key, count, ...group } = parseDice(term, { isCritHit, isAttackRoll, isSubtracted })
      if (!groups.has(key)) groups.set(key, { ...group, count: 0 })
      groups.get(key).count += count
      // Instead of rolling the extra dice from a crit, m gives them their highest number
      if (isCritHit && group.isCritMaxed) this.constant += count * group.die.setSize * group.die.sides
    }
    this.groups = [...groups.values()].filter(group => group.count > 0)
  }

  // The group with the d20 that can roll a natural 1 or 20, if the formula has one.
  // If there are several d20s, it's the one with a custom crit range.
  d20() {
    const d20s = this.groups.filter(({ die, isSubtracted }) => die.sides === 20 && die.setSize === 1 && !isSubtracted)
    return d20s.find(({ critFaces }) => critFaces > 1) ?? d20s[0] ?? null
  }

  // Average value of the formula
  avgRoll() {
    let avg = this.constant
    for (const group of this.groups) {
      const total = group.die.avg() * this.timesRolled(group)
      avg += group.isSubtracted ? -total : total
    }
    return avg
  }

  // Probability distribution of the formula.
  // keepNatural can leave out outcomes based on what the d20 lands on,
  // so the probabilities add up to less than 1.
  frequencies({ keepNatural = null } = {}) {
    const naturalGroup = keepNatural ? this.d20() : null
    let result = new Map([[0, 1]])
    for (const group of this.groups) {
      const dist = group.isSubtracted ? negateDist(group.die.distribution()) : group.die.distribution()
      for (let i = 0; i < this.timesRolled(group); i++) {
        const isNatural = group === naturalGroup && i === 0
        result = addDists(result, isNatural ? group.die.distribution(keepNatural) : dist)
      }
    }
    return addConstant(result, this.constant)
  }

  // Splits an attack roll into its d20 and everything else, so that the d20 can be rerolled by itself.
  // Without a d20, everything is in the rest.
  splitD20() {
    const group = this.d20()
    if (!group) return { die: null, rest: this.frequencies() }
    const others = new DiceFormula(this.formula, { isAttackRoll: true })
    others.groups.find(other => other.die.sides === 20 && other.critFaces === group.critFaces && !other.isSubtracted && other.die.setSize === 1).count--
    return { die: group.die, critFaces: group.critFaces, rest: others.frequencies() }
  }

  // On a crit, sets already have twice as many dice in them, and crit-only, maxed
  // or subtracted dice aren't rolled again
  timesRolled({ count, isSubtracted, isSet, isCritOnly, isCritMaxed }) {
    return this.isCritHit && !isSubtracted && !isSet && !isCritOnly && !isCritMaxed ? 2 * count : count
  }
}

// Split a formula into its terms, and whether each one is subtracted.
// Longer dashes count as minus signs too, since they're common in copied text.
function splitTerms(formula) {
  const [first, ...rest] = formula.replace(/[\u2212\u2013]/g, '-').split(/([+-])/)
  const terms = [{ term: first.trim(), isSubtracted: false }]
  for (let i = 0; i < rest.length; i += 2) {
    terms.push({ term: rest[i + 1].trim(), isSubtracted: rest[i] === '-' })
  }
  if (terms[0].term === '' && terms[1]?.isSubtracted) terms.shift() // starts with a minus sign
  return terms
}

function parseDice(term, { isCritHit, isAttackRoll, isSubtracted }) {
  const match = term.match(DICE_TERM)
  if (!match || Number(match[5]) < 1) throw new Error('Invalid dice formula')

  const [, critOnlyText, countText, mode = '', setText = '', sidesText, options] = match
  const sides = Number(sidesText)
  const isCritOnly = critOnlyText === 'C'
  if (isCritOnly && isAttackRoll) throw new Error('Crit-only dice only work in damage formulas')
  const isSet = setText !== ''
  const setSize = isSet ? Number(setText) : 1
  const count = setSize === 0 ? 0 : Number(countText || 1)

  const floors = [...options.matchAll(/f(\d+)/g)].map(option => Number(option[1]))
  const rerolls = [...options.matchAll(/r(\d+)/g)].map(option => Number(option[1]))
  const crits = [...options.matchAll(/c(\d+)%/g)].map(option => Number(option[1]))
  const maxes = [...options.matchAll(/m/g)]
  if ([floors, rerolls, crits, maxes].some(values => values.length > 1)) throw new Error('Use f, r, c and m only once per die')

  const isCritMaxed = maxes.length > 0
  if (isCritMaxed && isAttackRoll) throw new Error('Maxed crit dice only work in damage formulas')
  if (isCritMaxed && isCritOnly) throw new Error("Crit-only dice aren't doubled, so they can't use m")
  if (isCritMaxed && isSubtracted) throw new Error("Subtracted dice aren't doubled, so they can't use m")

  const [floor = 1] = floors
  if (floor < 1 || floor > sides) throw new Error(`The minimum roll of a d${sides} must be from 1 to ${sides}`)

  const [reroll = 0] = rerolls
  if (rerolls.length > 0 && (reroll < 1 || reroll >= sides)) {
    throw new Error(sides > 2 ? `Rerolls of a d${sides} must be from 1 to ${sides - 1}` : `A d${sides} can't use this reroll`)
  }

  const [critPercent = 5] = crits
  if (crits.length > 0) {
    if (isSubtracted) throw new Error("Subtracted dice can't have a crit chance")
    if (!isAttackRoll) throw new Error('Crit chances only work in attack rolls')
    if (sides !== 20 || count !== 1 || setSize !== 1) throw new Error('Crit chances only work on a single d20')
    if (critPercent % 5 !== 0 || critPercent < 5 || critPercent > 95) {
      throw new Error('Crit chances must be a multiple of 5%, up to 95%')
    }
  }
  const critFaces = critPercent / 5 // each side of a d20 is 5%

  return {
    key: [isSubtracted, isCritOnly, mode, isSet && setSize, sides, floor, reroll, critFaces, isCritMaxed].join(),
    die: new Die(sides, mode, { floor, reroll, setSize: isCritHit && isSet && !isSubtracted && !isCritOnly && !isCritMaxed ? 2 * setSize : setSize }),
    count: isCritOnly && !isCritHit ? 0 : count,
    isSubtracted,
    isSet,
    isCritOnly,
    isCritMaxed,
    critFaces,
  }
}

// What a damage formula rolls on a hit or a critical hit, like "2d6+4" or "5d6+4" for "2d6+4+C1d6".
// It's simplified, so like dice and all the flat bonuses are combined.
export function simplifyFormula(formula, { isCritHit = false } = {}) {
  new DiceFormula(formula) // throws an error if it isn't valid

  let constant = 0
  const added = new Map() // {dice without their count: count}
  const subtracted = new Map()
  for (const { term, isSubtracted } of splitTerms(formula)) {
    const sign = isSubtracted ? -1 : 1
    if (CONSTANT_TERM.test(term)) {
      constant += sign * Number(term)
      continue
    }
    const [, critOnly, countText, mode = '', setSize = '', sides, options] = term.match(DICE_TERM)
    if (critOnly && !isCritHit) continue
    const count = Number(countText || 1)
    const isMaxed = options.includes('m')
    const multiplier = !isCritHit || critOnly || isMaxed || isSubtracted ? 1 : 2
    // Sets get bigger, and other dice are rolled more times
    const dice = `${mode}${setSize && setSize * multiplier}d${sides}${options.replace('m', '')}`
    const group = isSubtracted ? subtracted : added
    group.set(dice, (group.get(dice) ?? 0) + (setSize ? count : count * multiplier))
    if (isCritHit && isMaxed) constant += count * (setSize || 1) * sides
  }

  const terms = group => [...group]
    .filter(([, count]) => count > 0)
    .map(([dice, count]) => (count === 1 && /^[ADE]/.test(dice) ? '' : count) + dice)
  const plus = [...terms(added), ...(constant > 0 ? [constant] : [])]
  const minus = [...terms(subtracted), ...(constant < 0 ? [-constant] : [])]
  return (plus.join('+') + minus.map(term => `-${term}`).join('')) || '0'
}

// What's wrong with a formula, or '' if it's valid
export function formulaError(formula, options) {
  try {
    new DiceFormula(formula, options)
    return ''
  } catch (err) {
    return err.message
  }
}
