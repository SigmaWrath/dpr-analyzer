import { Analyzer } from './Analyzer.js'
import { Attack } from './Attack.js'

// Round to 1 decimal place. Exact ties go to the even digit (7.25 -> 7.2), where toFixed rounds them up.
export function roundToTenth(x) {
  return x % 1 === 0.25 ? Math.floor(x) + 0.2 : Number(x.toFixed(1))
}

// Run the full analysis for the UI. Returns plain objects keyed by AC and/or damage:
//   averages:     {AC: average damage}
//   crossSection: {damage: probability} at the test AC
//   threeD:       {AC: {damage: probability}}
export function analyze({ title, attacks, acs, isCritFail }) {
  const build = new Analyzer(title)
  for (const { name, damagef, hitf, times } of attacks) {
    build.add(new Attack({ name, damagef, toHitf: hitf, isCrit: isCritFail }), Number(times))
  }

  const averages = {}
  const threeD = {}
  for (let ac = Number(acs.min); ac <= Number(acs.max); ac++) {
    averages[ac] = roundToTenth(build.getAvg(ac))
    threeD[ac] = Object.fromEntries(build.simulate(ac))
  }
  const crossSection = Object.fromEntries(build.simulate(Number(acs.test)))

  return { averages, crossSection, threeD }
}
