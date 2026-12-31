import { Analyzer } from './Analyzer.js'
import { prepareRound, roundAt, whatIf } from './round.js'

// Round to 1 decimal place. Exact ties go to the even digit (7.25 -> 7.2), where toFixed rounds them up.
export function roundToTenth(x) {
  return x % 1 === 0.25 ? Math.floor(x) + 0.2 : Number(x.toFixed(1))
}

// Run the full analysis for the UI. The build is described in round.js. Returns:
//   averages:     {AC: average damage}
//   crossSection: {damage: probability} at the test AC
//   threeD:       {AC: {damage: probability}}
//   round:        the round at the test AC, for the functions in round.js
export function analyze({ title, attacks, riders, pools, laneRiders, acs, isCritFail }) {
  const prepared = prepareRound({ attacks, riders, pools, laneRiders, isCritFail })
  const simulate = prepared.hasRiders ? simulateInOrder(prepared) : simulateSeparately(title, prepared)

  const averages = {}
  const threeD = {}
  for (let ac = Number(acs.min); ac <= Number(acs.max); ac++) {
    const { average, dist } = simulate(ac)
    averages[ac] = roundToTenth(average)
    threeD[ac] = Object.fromEntries(dist)
  }
  const crossSection = Object.fromEntries(simulate(Number(acs.test)).dist)

  return { averages, crossSection, threeD, round: roundAt(prepared, Number(acs.test)) }
}

// Riders make attacks depend on what happened before them
function simulateInOrder(prepared) {
  return ac => whatIf(roundAt(prepared, ac))
}

// Without riders, the attacks don't affect each other
function simulateSeparately(title, { steps }) {
  const build = new Analyzer(title)
  const times = new Map()
  for (const { attack } of steps) times.set(attack.attack, (times.get(attack.attack) ?? 0) + 1)
  for (const [attack, count] of times) build.add(attack, count)
  return ac => ({ average: build.getAvg(ac), dist: build.simulate(ac) })
}
