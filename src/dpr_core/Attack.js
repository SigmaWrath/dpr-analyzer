import { DiceFormula } from './DiceFormula.js'
import { addProbability, halveDist, scaleDist, superpositionDists } from './probabilityUtils.js'

// Saving throws are assumed to fail half of the time
const SAVE_FAIL_CHANCE = 0.5

export class Attack {
  // toHitf is a dice formula, "SAVE" (no damage on success) or "SAVE HALF" (half damage on success)
  constructor({ name, damagef, toHitf, isCrit = false }) {
    this.name = name
    this.isSave = toHitf.includes('SAVE')
    this.isHalfOnSave = this.isSave && toHitf.includes('HALF')

    const damage = new DiceFormula(damagef)
    this.damageAvgOnHit = damage.avgRoll()
    this.damageDistOnHit = damage.frequencies()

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
      const critDamage = new DiceFormula(damagef, { isCritHit: true })
      this.natural20Chance = d20.die.distribution(face => face === 20).get(20)
      this.critAvg = critDamage.avgRoll()
      this.critDist = critDamage.frequencies()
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

// Attack rolls need to equal or exceed the AC
function probAtLeast(dist, ac) {
  let probability = 0
  for (const [roll, prob] of dist) {
    if (roll >= ac) probability += prob
  }
  return probability
}
