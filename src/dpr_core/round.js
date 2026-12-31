import { addDists, addProbability, scaleDist, superpositionDists } from './probabilityUtils.js'
import { prepareRiders, RiderAttack } from './RiderAttack.js'

// Attacks happen in this order, and from top to bottom within each lane
export const LANES = ['action', 'bonus', 'other']

// How an attack is affected by a prone target: melee attacks have advantage, and ranged ones have disadvantage.
// The other lane is mostly for reactions, and the target has usually stood up by then.
export const proneEffect = ({ prone, lane }) => prone ?? (lane === 'other' ? 'none' : 'melee')
const PRONE_ADVANTAGE = { melee: [1], ranged: [-1], none: [] }

// Who has the bonus action. A rider can take it before any bonus action attacks happen, and then they're skipped.
const FREE = 0
const TAKEN_BY_RIDER = 1
const TAKEN_BY_ATTACK = 2

// A round can branch in too many ways to analyze if lots of riders have lots of uses
const MAX_STATES = 3000
export class TooManyStatesError extends Error {}

// Prepare a round, so that it can be analyzed against different ACs.
//   attacks:    [{name, damagef, hitf, times, lane, prone, riders: [name]}]. For prone, see proneEffect.
//   riders:     [rider] and
//   pools:      [pool], as described in RiderAttack.js
//   laneRiders: {lane: [rider name]}, for riders that apply to every attack in a lane
export function prepareRound({ attacks, riders = [], pools = [], laneRiders = {}, isCritFail }) {
  const prepared = prepareRiders(riders, pools)

  const steps = [] // every individual attack, in order
  for (const lane of LANES) {
    for (const item of attacks) {
      const { name, damagef, hitf, times, lane: attackLane = 'action', riders: own = [] } = item
      if (attackLane !== lane) continue
      const names = [...new Set([...own, ...(laneRiders[lane] ?? [])])]
      const attack = new RiderAttack({
        name,
        damagef,
        toHitf: hitf,
        isCrit: isCritFail,
        riders: names.map(riderName => prepared.get(riderName)).filter(Boolean),
      })
      const proneAdvantage = PRONE_ADVANTAGE[proneEffect(item)]
      for (let i = 1; i <= Number(times); i++) {
        steps.push({ id: `${name}#${i}`, name: Number(times) > 1 ? `${name} (${i} of ${times})` : name, lane, attack, proneAdvantage })
      }
    }
  }

  // Everything that can run out: the uses of a rider, or one tier of a pool
  const resourcesOf = ({ attack }) => new Set(attack.riders.flatMap(({ options }) => options.map(({ resource }) => resource)))
  const limited = [...new Set(steps.flatMap(step => [...resourcesOf(step)]))].filter(({ limit }) => limit < Infinity)

  // What still matters from each step on, and how many more times each resource could be used.
  // Rounds that only differ in things that no longer matter are combined.
  const upcoming = [{ uses: limited.map(() => 0), bonus: false, hasAdvantage: false, isProne: false }]
  for (const step of [...steps].reverse()) {
    const [next] = upcoming
    const { lane, attack, proneAdvantage } = step
    const resources = resourcesOf(step)
    upcoming.unshift({
      uses: next.uses.map((count, i) => count + Number(resources.has(limited[i]))),
      bonus: next.bonus || lane === 'bonus' || attack.riders.some(({ isBonusAction }) => isBonusAction),
      hasAdvantage: next.hasAdvantage || attack.die !== null,
      isProne: next.isProne || (attack.die !== null && proneAdvantage.length > 0) || attack.riders.some(({ condition }) => condition === 'prone'),
    })
  }

  return { steps, limited, upcoming, hasRiders: steps.some(({ attack }) => attack.riders.length > 0) }
}

// A round against a given AC, which is what the functions below work with
export function roundAt(prepared, ac) {
  return { ...prepared, ac, transitions: prepared.steps.map(() => new Map()) }
}

// The state of a round between two attacks:
//   uses:         how much is left of each limited resource
//   bonus:        who has the bonus action
//   hasAdvantage: whether the next attack roll has advantage
//   isProne:      whether the target is prone
const simplifyState = ({ uses, bonus, hasAdvantage, isProne }, upcoming) => ({
  uses: uses.map((count, i) => Math.min(count, upcoming.uses[i])),
  bonus: upcoming.bonus ? bonus : FREE,
  hasAdvantage: hasAdvantage && upcoming.hasAdvantage,
  isProne: isProne && upcoming.isProne,
})
const keyOf = ({ uses, bonus, hasAdvantage, isProne }) => `${bonus}${Number(hasAdvantage)}${Number(isProne)}:${uses}`
const startOf = ({ limited, upcoming }) =>
  simplifyState({ uses: limited.map(({ limit }) => limit), bonus: FREE, hasAdvantage: false, isProne: false }, upcoming[0])

// Each way that a step can go: [{outcome, next: the state afterwards}]
function transitionsFrom(round, i, state) {
  const cache = round.transitions[i]
  const key = keyOf(state)
  if (cache.has(key)) return cache.get(key)

  const { lane, attack, proneAdvantage } = round.steps[i]
  const { limited, upcoming, ac } = round
  let result
  if (lane === 'bonus' && state.bonus === TAKEN_BY_RIDER) {
    const outcome = { id: 'skipped', probability: 1, average: 0, dist: new Map([[0, 1]]), used: [] }
    result = [{ outcome, next: simplifyState(state, upcoming[i + 1]) }]
  } else {
    const bonus = lane === 'bonus' ? TAKEN_BY_ATTACK : state.bonus
    const isLeft = ({ resource }) => resource.limit === Infinity || state.uses[limited.indexOf(resource)] > 0
    // The first option that's left for each rider, such as its highest spell slot
    const choices = attack.riders.map(({ options, isBonusAction }) => isBonusAction && bonus !== FREE ? -1 : options.findIndex(isLeft))
    const advantage = [...(state.hasAdvantage ? [1] : []), ...(state.isProne ? proneAdvantage : [])]

    result = attack.outcomes(ac, { choices, advantage, isProne: state.isProne }).map(outcome => {
      const used = outcome.used.map(index => attack.riders[index])
      const resources = outcome.used.map(index => attack.riders[index].options[choices[index]].resource)
      const next = {
        uses: state.uses.map((count, index) => count - resources.filter(resource => resource === limited[index]).length),
        bonus: used.some(({ isBonusAction }) => isBonusAction) ? TAKEN_BY_RIDER : bonus,
        // Attack rolls use up the advantage that they had, but saving throws don't
        hasAdvantage: Boolean(outcome.givesAdvantage) || (attack.attack.isSave && state.hasAdvantage),
        isProne: state.isProne || Boolean(outcome.knocksProne),
      }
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
