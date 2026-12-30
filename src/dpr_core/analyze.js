import { Analyzer } from './Analyzer.js'
import { Attack, critVersion } from './Attack.js'
import { listAttacks } from './round.js'

// Round to 1 decimal place. Exact ties go to the even digit (7.25 -> 7.2), where toFixed rounds them up.
export function roundToTenth(x) {
  return x % 1 === 0.25 ? Math.floor(x) + 0.2 : Number(x.toFixed(1))
}

// Run the full analysis for the UI. Returns:
//   averages:     {AC: average damage}
//   crossSection: {damage: probability} at the test AC
//   threeD:       {AC: {damage: probability}}
//   round:        every attack at the test AC, from listAttacks()
export function analyze({ title, attacks, acs, isCritFail }) {
  const build = new Analyzer(title)
  const entries = attacks.map(({ name, damagef, hitf, times }) => ({
    name,
    attack: new Attack({ name, damagef, toHitf: hitf, isCrit: isCritFail }),
    times: Number(times),
    critDamage: isCritFail ? critVersion({ damagef, hitf }) : null,
  }))
  for (const { attack, times } of entries) build.add(attack, times)

  const averages = {}
  const threeD = {}
  for (let ac = Number(acs.min); ac <= Number(acs.max); ac++) {
    averages[ac] = roundToTenth(build.getAvg(ac))
    threeD[ac] = Object.fromEntries(build.simulate(ac))
  }
  const crossSection = Object.fromEntries(build.simulate(Number(acs.test)))

  const round = listAttacks(entries, Number(acs.test))

  return { averages, crossSection, threeD, round }
}
