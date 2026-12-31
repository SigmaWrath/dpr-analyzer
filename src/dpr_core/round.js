import { addDists, addProbability, scaleDist, superpositionDists } from './probabilityUtils.js'
import { prepareRider, RiderAttack } from './RiderAttack.js'

// Attacks happen in this order, and from top to bottom within each lane
export const LANES = ['action', 'bonus', 'other']

// Who has the bonus action. A rider can take it before any bonus action attacks happen, and then they're skipped.
const FREE = 0
const TAKEN_BY_RIDER = 1
const TAKEN_BY_ATTACK = 2

// A round can branch in too many ways to analyze if lots of riders have lots of uses
const MAX_STATES = 3000
export class TooManyStatesError extends Error {}

// Prepare a round, so that it can be analyzed against different ACs.
//   attacks:    [{name, damagef, hitf, times, lane, riders: [name]}]
//   riders:     [rider], as described in RiderAttack.js
//   laneRiders: {lane: [rider name]}, for riders that apply to every attack in a lane
export function prepareRound({ attacks, riders = [], laneRiders = {}, isCritFail }) {
  const prepared = new Map(riders.map(rider => [rider.name, prepareRider(rider)]))

  const steps = [] // every individual attack, in order
  for (const lane of LANES) {
    for (const { name, damagef, hitf, times, lane: attackLane = 'action', riders: own = [] } of attacks) {
      if (attackLane !== lane) continue
      const names = [...new Set([...own, ...(laneRiders[lane] ?? [])])]
      const attack = new RiderAttack({
        name,
        damagef,
        toHitf: hitf,
        isCrit: isCritFail,
        riders: names.map(riderName => prepared.get(riderName)).filter(Boolean),
      })
      for (let i = 1; i <= Number(times); i++) {
        steps.push({ id: `${name}#${i}`, name: Number(times) > 1 ? `${name} (${i} of ${times})` : name, lane, attack })
      }
    }
  }

  const limited = [...new Set(steps.flatMap(({ attack }) => attack.riders))].filter(({ limit }) => limit < Infinity)

  // How many more times each rider could come up from each step on, and whether the bonus action still matters.
  // Rounds that only differ in things that no longer matter are combined.
  const upcoming = [{ uses: limited.map(() => 0), bonus: false }]
  for (const { lane, attack } of [...steps].reverse()) {
    const [next] = upcoming
    upcoming.unshift({
      uses: next.uses.map((count, i) => count + Number(attack.riders.includes(limited[i]))),
      bonus: next.bonus || lane === 'bonus' || attack.riders.some(({ isBonusAction }) => isBonusAction),
    })
  }

  return { steps, limited, upcoming, hasRiders: steps.some(({ attack }) => attack.riders.length > 0) }
}

// A round against a given AC, which is what the functions below work with
export function roundAt(prepared, ac) {
  return { ...prepared, ac, transitions: prepared.steps.map(() => new Map()) }
}

const simplifyState = ({ uses, bonus }, upcoming) => ({
  uses: uses.map((count, i) => Math.min(count, upcoming.uses[i])),
  bonus: upcoming.bonus ? bonus : FREE,
})
const keyOf = ({ uses, bonus }) => `${bonus}:${uses}`
const startOf = ({ limited, upcoming }) => simplifyState({ uses: limited.map(({ limit }) => limit), bonus: FREE }, upcoming[0])

// Each way that a step can go: [{outcome, next: the state afterwards}]
function transitionsFrom(round, i, state) {
  const cache = round.transitions[i]
  const key = keyOf(state)
  if (cache.has(key)) return cache.get(key)

  const { lane, attack } = round.steps[i]
  const { limited, upcoming, ac } = round
  let result
  if (lane === 'bonus' && state.bonus === TAKEN_BY_RIDER) {
    const outcome = { id: 'skipped', probability: 1, average: 0, dist: new Map([[0, 1]]), used: [] }
    result = [{ outcome, next: simplifyState(state, upcoming[i + 1]) }]
  } else {
    const bonus = lane === 'bonus' ? TAKEN_BY_ATTACK : state.bonus
    const isAvailable = attack.riders.map(rider => {
      const index = limited.indexOf(rider)
      return (index === -1 || state.uses[index] > 0) && !(rider.isBonusAction && bonus !== FREE)
    })
    result = attack.outcomes(ac, isAvailable).map(outcome => {
      const used = outcome.used.map(index => attack.riders[index])
      const uses = state.uses.map((count, index) => count - Number(used.includes(limited[index])))
      const next = { uses, bonus: used.some(({ isBonusAction }) => isBonusAction) ? TAKEN_BY_RIDER : bonus }
      return { outcome: { ...outcome, used: used.map(({ name }) => name) }, next: simplifyState(next, upcoming[i + 1]) }
    })
  }
  if (cache.size >= MAX_STATES) throw new TooManyStatesError('This round has too many riders with limited uses to analyze')
  cache.set(key, result)
  return result
}

// What happens in a round when some attacks go a certain way.
//   picks: {attack id: outcome id}. Attacks without a pick can go any way.
// The probability is the chance of all the picks happening, and the average and
// distribution are the damage of the whole round when they do.
export function whatIf(round, picks = {}) {
  let states = new Map([['', { state: startOf(round), probability: 1, sum: 0, dist: new Map([[0, 1]]) }]])
  for (const [i, { id }] of round.steps.entries()) {
    const nextStates = new Map()
    for (const { state, probability, sum, dist } of states.values()) {
      // Combine the outcomes that lead to the same state before adding their damage, since that's the slow part
      const groups = new Map()
      for (const { outcome, next } of transitionsFrom(round, i, state)) {
        if (outcome.probability === 0 || (picks[id] && picks[id] !== outcome.id)) continue
        const key = keyOf(next)
        const group = groups.get(key) ?? { next, probability: 0, average: 0, dist: new Map() }
        group.probability += outcome.probability
        group.average += outcome.probability * outcome.average
        group.dist = superpositionDists(group.dist, scaleDist(outcome.dist, outcome.probability))
        groups.set(key, group)
      }
      for (const [key, group] of groups) {
        const damage = addDists(dist, group.dist)
        const previous = nextStates.get(key)
        nextStates.set(key, {
          state: group.next,
          probability: (previous?.probability ?? 0) + probability * group.probability,
          sum: (previous?.sum ?? 0) + sum * group.probability + probability * group.average,
          dist: previous ? superpositionDists(previous.dist, damage) : damage,
        })
      }
    }
    states = nextStates
  }

  let probability = 0
  let sum = 0
  const dist = new Map()
  for (const state of states.values()) {
    probability += state.probability
    sum += state.sum
    for (const [damage, prob] of state.dist) addProbability(dist, damage, prob)
  }
  if (probability === 0) return { probability: 0, average: 0, dist: new Map([[0, 1]]) }
  return { probability, average: sum / probability, dist: scaleDist(dist, 1 / probability) }
}

// Chances of reaching each state before every step, with the picks before it
function chancesBefore(round, picks) {
  const start = startOf(round)
  const before = [new Map([[keyOf(start), { state: start, probability: 1 }]])]
  for (const [i, { id }] of round.steps.entries()) {
    const nextStates = new Map()
    for (const { state, probability } of before[i].values()) {
      for (const { outcome, next } of transitionsFrom(round, i, state)) {
        if (picks[id] && picks[id] !== outcome.id) continue
        const key = keyOf(next)
        if (!nextStates.has(key)) nextStates.set(key, { state: next, probability: 0 })
        nextStates.get(key).probability += probability * outcome.probability
      }
    }
    before.push(nextStates)
  }
  return before
}

// Chances of the picks from each step on happening, from every state that can be reached
function chancesAfter(round, picks, before) {
  const after = [...before.keys()].map(() => new Map())
  for (const key of before.at(-1).keys()) after.at(-1).set(key, 1)
  for (let i = round.steps.length - 1; i >= 0; i--) {
    const pick = picks[round.steps[i].id]
    for (const [key, { state }] of before[i]) {
      let chance = 0
      for (const { outcome, next } of transitionsFrom(round, i, state)) {
        if (!pick || pick === outcome.id) chance += outcome.probability * (after[i + 1].get(keyOf(next)) ?? 0)
      }
      after[i].set(key, chance)
    }
  }
  return after
}

const OUTCOME_ORDER = ['miss', 'hit', 'crit', 'fail', 'success', 'skipped']

// Every attack in the round, with the chance of each way that it can go. Because attacks share riders,
// how one goes can change the odds of the others, so the chances take the picks for all the other attacks into account.
// Returns [{id, name, lane, outcomes: [{id, probability, average, formula}]}]. There's no formula if it can vary.
export function listAttacks(round, picks = {}) {
  const before = chancesBefore(round, picks)
  const after = chancesAfter(round, picks, before)

  return round.steps.map(({ id, name, lane, attack }, i) => {
    const outcomes = new Map()
    // Even impossible outcomes are listed, except for being skipped
    for (const { id: outcomeId } of attack.attack.outcomes(round.ac)) outcomes.set(outcomeId, { weight: 0, sum: 0, formulas: new Set() })

    let total = 0
    for (const { state, probability } of before[i].values()) {
      for (const { outcome, next } of transitionsFrom(round, i, state)) {
        // States that the picks rule out don't have a chance
        const nextChance = after[i + 1].get(keyOf(next)) ?? chanceFrom(round, i + 1, next, picks)
        const weight = probability * outcome.probability * nextChance
        if (weight === 0) continue
        if (!outcomes.has(outcome.id)) outcomes.set(outcome.id, { weight: 0, sum: 0, formulas: new Set() })
        const entry = outcomes.get(outcome.id)
        entry.weight += weight
        entry.sum += weight * outcome.average
        entry.formulas.add(outcome.formula)
        total += weight
      }
    }
    return {
      id,
      name,
      lane,
      outcomes: [...outcomes]
        .sort(([a], [b]) => OUTCOME_ORDER.indexOf(a) - OUTCOME_ORDER.indexOf(b))
        .map(([outcomeId, { weight, sum, formulas }]) => ({
          id: outcomeId,
          probability: total > 0 ? weight / total : 0,
          average: weight > 0 ? sum / weight : 0,
          formula: formulas.size === 1 ? [...formulas][0] : undefined,
        })),
    }
  })
}

// Chance of the picks from a step on happening, for a state that's only reached by going against an earlier pick
function chanceFrom(round, i, state, picks) {
  let states = new Map([[keyOf(state), { state, probability: 1 }]])
  for (; i < round.steps.length; i++) {
    const pick = picks[round.steps[i].id]
    const nextStates = new Map()
    for (const { state: from, probability } of states.values()) {
      for (const { outcome, next } of transitionsFrom(round, i, from)) {
        if (pick && pick !== outcome.id) continue
        const key = keyOf(next)
        if (!nextStates.has(key)) nextStates.set(key, { state: next, probability: 0 })
        nextStates.get(key).probability += probability * outcome.probability
      }
    }
    states = nextStates
  }
  return [...states.values()].reduce((sum, { probability }) => sum + probability, 0)
}

// Average number of times that each rider is used in a round: {rider name: uses}
export function riderUses(round) {
  const uses = {}
  for (const [i, states] of chancesBefore(round, {}).entries()) {
    if (i === round.steps.length) break
    for (const { state, probability } of states.values()) {
      for (const { outcome } of transitionsFrom(round, i, state)) {
        for (const name of outcome.used) uses[name] = (uses[name] ?? 0) + probability * outcome.probability
      }
    }
  }
  return uses
}

// Leave out picks that can't happen, like a crit after turning crits off
export function possiblePicks(round, picks) {
  const possible = {}
  for (const { id, outcomes } of listAttacks(round)) {
    if (outcomes.some(outcome => outcome.id === picks[id] && outcome.probability > 0)) possible[id] = picks[id]
  }
  return possible
}

// Play out one round at random. Attacks with a pick always go that way.
//   random returns a number from 0 up to 1, like Math.random
// Returns {total, results: {attack id: {outcome, damage, used: [rider name]}}}
export function sampleRound(round, picks = {}, random = Math.random) {
  const after = chancesAfter(round, picks, chancesBefore(round, picks))
  let state = startOf(round)
  let total = 0
  const results = {}
  for (const [i, { id }] of round.steps.entries()) {
    const choices = transitionsFrom(round, i, state)
      .filter(({ outcome }) => !picks[id] || picks[id] === outcome.id)
      .map(transition => [transition, transition.outcome.probability * (after[i + 1].get(keyOf(transition.next)) ?? 0)])
    const { outcome, next } = pickRandom(choices, random)
    const damage = pickRandom([...outcome.dist], random)
    results[id] = { outcome: outcome.id, damage, used: outcome.used }
    total += damage
    state = next
  }
  return { total, results }
}

// Choose from [value, probability] pairs
function pickRandom(choices, random) {
  const possible = choices.filter(([, probability]) => probability > 0)
  let remaining = random() * possible.reduce((sum, [, probability]) => sum + probability, 0)
  for (const [value, probability] of possible) {
    remaining -= probability
    if (remaining < 0) return value
  }
  return possible.at(-1)[0] // only reached because of rounding errors
}
