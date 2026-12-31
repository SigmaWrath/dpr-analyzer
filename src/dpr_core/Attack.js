import { DiceFormula, simplifyFormula } from './DiceFormula.js'
import { addProbability, halveDist, scaleDist, superpositionDists } from './probabilityUtils.js'

// Saving throws are assumed to fail half of the time
export const SAVE_FAIL_CHANCE = 0.5

// What an attack's damage formula turns into on a critical hit, or null if the attack can't crit
export function critVersion({ damagef, hitf }) {
  const canCrit = !hitf.includes('SAVE') && new DiceFormula(hitf, { isAttackRoll: true }).d20() !== null
  return canCrit ? simplifyFormula(damagef, { isCritHit: true }) : null
}

export class Attack {
  // toHitf is a dice formula, "SAVE" (no damage on success) or "SAVE HALF" (half damage on success)
  constructor({ name, damagef, toHitf, isCrit = false }) {
    this.name = name
    this.damagef = damagef
    this.toHitf = toHitf
    this.isSave = toHitf.includes('SAVE')
    this.isHalfOnSave = this.isSave && toHitf.includes('HALF')

    const onHit = damageRoll(new DiceFormula(damagef))
    this.damageAvgOnHit = onHit.avg
    this.damageDistOnHit = onHit.dist

    if (this.isSave) return

    // Only attack rolls that include a d20 can crit: saving throws and flat numbers can't
    const toHit = new DiceFormula(toHitf, { isAttackRoll: true })
    const d20 = isCrit ? toHit.d20() : null
    if (!d20) {
      this.hitDist = toHit.frequencies()
    } else {
      // A natural 1 always misses and a natural 20 always crits. Other numbers
      // in the crit range, like a Champion's 19, only crit if they hit the AC.
      const lowestCrit = 21 - d20.critFaces
      this.hitDist = toHit.frequencies({ keepNatural: face => face > 1 && face < lowestCrit })
      this.critRangeDist = toHit.frequencies({ keepNatural: face => face >= lowestCrit && face < 20 })
      this.natural20Chance = d20.die.distribution(face => face === 20).get(20)
      const onCrit = damageRoll(new DiceFormula(damagef, { isCritHit: true }))
      this.critAvg = onCrit.avg
      this.critDist = onCrit.dist
    }
  }

  // Probability of hitting a given AC, not including critical hits
  probToHit(ac) {
    return this.isSave ? SAVE_FAIL_CHANCE : probAtLeast(this.hitDist, ac)
  }

  // Probability of a critical hit against a given AC
  probToCrit(ac) {
    return this.critDist ? this.natural20Chance + probAtLeast(this.critRangeDist, ac) : 0
  }

  // Damage distribution against a given AC
  damageDist(ac) {
    const hitProb = this.probToHit(ac)
    const critProb = this.probToCrit(ac)
    let result = scaleDist(this.damageDistOnHit, hitProb)

    if (this.isHalfOnSave) {
      return superpositionDists(result, halveDist(scaleDist(this.damageDistOnHit, 1 - hitProb)))
    }
    if (critProb > 0) {
      result = superpositionDists(result, scaleDist(this.critDist, critProb))
    }
    addProbability(result, 0, 1 - hitProb - critProb) // misses
    return result
  }

  // Each way the attack can go against a given AC. The average and distribution are the damage when that happens.
  // The formula is what gets rolled for it, if it's a full roll of the damage formula.
  outcomes(ac) {
    const onHit = { average: this.damageAvgOnHit, dist: this.damageDistOnHit, formula: simplifyFormula(this.damagef) }
    const noDamage = { average: 0, dist: new Map([[0, 1]]) }
    if (this.isSave) {
      const onSave = this.isHalfOnSave ? { average: onHit.average / 2, dist: halveDist(onHit.dist) } : noDamage
      return [
        { id: 'fail', probability: SAVE_FAIL_CHANCE, ...onHit },
        { id: 'success', probability: 1 - SAVE_FAIL_CHANCE, ...onSave },
      ]
    }
    const hitProb = this.probToHit(ac)
    const critProb = this.probToCrit(ac)
    const outcomes = [
      { id: 'miss', probability: 1 - hitProb - critProb, ...noDamage },
      { id: 'hit', probability: hitProb, ...onHit },
    ]
    if (this.critDist) {
      const formula = simplifyFormula(this.damagef, { isCritHit: true })
      outcomes.push({ id: 'crit', probability: critProb, average: this.critAvg, dist: this.critDist, formula })
    }
    // Rounding errors can leave a tiny chance of something impossible
    return outcomes.map(outcome => outcome.probability < 1e-12 ? { ...outcome, probability: 0 } : outcome)
  }

  // Average damage against a given AC
  damageAvg(ac) {
    const hitProb = this.probToHit(ac)
    const critProb = this.probToCrit(ac)
    let result = this.damageAvgOnHit * hitProb
    if (this.isHalfOnSave) {
      result += (this.damageAvgOnHit / 2) * (1 - hitProb)
    }
    if (critProb > 0) {
      result += critProb * this.critAvg
    }
    return result
  }
}

// Average and distribution of a damage formula. Penalties can't bring damage below 0.
export function damageRoll(formula) {
  const dist = formula.frequencies()
  if (![...dist.keys()].some(value => value < 0)) return { avg: formula.avgRoll(), dist }

  const result = new Map()
  let avg = 0
  for (const [value, prob] of dist) {
    const damage = Math.max(value, 0)
    addProbability(result, damage, prob)
    avg += damage * prob
  }
  return { avg, dist: result }
}

// Attack rolls need to equal or exceed the AC
function probAtLeast(dist, ac) {
  let probability = 0
  for (const [roll, prob] of dist) {
    if (roll >= ac) probability += prob
  }
  return probability
}
