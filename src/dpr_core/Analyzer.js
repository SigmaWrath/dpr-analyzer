import { addDists } from './probabilityUtils.js'

// Combines the damage of a group of attacks
export class Analyzer {
  constructor(name) {
    this.name = name
    this.attacks = [] // [{attack, times}]
    this.damageDists = new Map() // cache of {AC: damage distribution}
  }

  add(attack, times) {
    if (times > 0) {
      this.attacks.push({ attack, times })
      this.damageDists.clear()
    }
  }

  // Damage distribution of the combined attacks against a given AC
  simulate(ac) {
    if (!this.damageDists.has(ac)) {
      let result = new Map([[0, 1]])
      for (const { attack, times } of this.attacks) {
        const attackDist = attack.damageDist(ac)
        for (let i = 0; i < times; i++) {
          result = addDists(result, attackDist)
        }
      }
      this.damageDists.set(ac, result)
    }
    return this.damageDists.get(ac)
  }

  // Average damage of the combined attacks against a given AC
  getAvg(ac) {
    let avgDamage = 0
    for (const { attack, times } of this.attacks) {
      avgDamage += attack.damageAvg(ac) * times
    }
    return avgDamage
  }
}
