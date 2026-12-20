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

    this.critChance = 0
    if (this.isSave) return

    // Only attack rolls that include a d20 can crit: saving throws and flat numbers can't
    const toHit = new DiceFormula(toHitf)
    const d20 = isCrit ? toHit.d20() : null
    this.hitDist = toHit.frequencies({ excludeNaturals: d20 !== null })
    if (d20) {
      const critDamage = new DiceFormula(damagef, { isCritHit: true })
      this.critChance = d20.distribution().get(20)
      this.critAvg = critDamage.avgRoll()
      this.critDist = critDamage.frequencies()
    }
  }

  // Probability of hitting a given AC, not including critical hits
  probToHit(ac) {
    if (this.isSave) return SAVE_FAIL_CHANCE

    let probability = 0
    for (const [roll, prob] of this.hitDist) {
      if (roll >= ac) probability += prob // "equal or exceed" to succeed on a d20 test
    }
    return probability
  }

  // Damage distribution against a given AC
  damageDist(ac) {
    const hitProb = this.probToHit(ac)
    let result = scaleDist(this.damageDistOnHit, hitProb)

    if (this.isHalfOnSave) {
      return superpositionDists(result, halveDist(scaleDist(this.damageDistOnHit, 1 - hitProb)))
    }
    if (this.critChance > 0) {
      result = superpositionDists(result, scaleDist(this.critDist, this.critChance))
    }
    addProbability(result, 0, 1 - hitProb - this.critChance) // misses
    return result
  }

  // Average damage against a given AC
  damageAvg(ac) {
    const hitProb = this.probToHit(ac)
    let result = this.damageAvgOnHit * hitProb
    if (this.isHalfOnSave) {
      result += (this.damageAvgOnHit / 2) * (1 - hitProb)
    }
    if (this.critChance > 0) {
      result += this.critChance * this.critAvg
    }
    return result
  }
}
