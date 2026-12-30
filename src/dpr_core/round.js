import { addDists } from './probabilityUtils.js'

// Every individual attack in a round against a given AC, with each way that it can go.
// An attack that's made several times has an entry for each one.
//   entries: [{name, attack, times, critDamage}]
export function listAttacks(entries, ac) {
  return entries.flatMap(({ name, attack, times, critDamage }) => {
    const shared = {
      critDamage,
      average: attack.damageAvg(ac),
      dist: attack.damageDist(ac),
      outcomes: attack.outcomes(ac),
    }
    return Array.from({ length: times }, (_, i) => ({
      id: `${name}#${i + 1}`,
      name: times > 1 ? `${name} (${i + 1} of ${times})` : name,
      ...shared,
    }))
  })
}

// The outcome that was picked for an attack, or null if it can go any way.
// Picks that can't happen, like a crit after turning crits off, are ignored.
export function pickedOutcome(attack, picks) {
  return attack.outcomes.find(({ id, probability }) => id === picks[attack.id] && probability > 0) ?? null
}

// What happens in a round when some attacks go a certain way.
//   picks: {attack id: outcome id}. Attacks without a pick can go any way.
// The probability is the chance of all the picks happening, and the average and
// distribution are the damage of the whole round when they do.
export function whatIf(attacks, picks) {
  let probability = 1
  let average = 0
  let dist = new Map([[0, 1]])
  for (const attack of attacks) {
    const outcome = pickedOutcome(attack, picks)
    probability *= outcome?.probability ?? 1
    average += (outcome ?? attack).average
    dist = addDists(dist, (outcome ?? attack).dist)
  }
  return { probability, average, dist }
}

// Play out one round at random. Attacks with a pick always go that way.
//   random returns a number from 0 up to 1, like Math.random
// Returns {total, results: {attack id: {outcome, damage}}}
export function sampleRound(attacks, picks = {}, random = Math.random) {
  let total = 0
  const results = {}
  for (const attack of attacks) {
    const outcome = pickedOutcome(attack, picks)
      ?? pickRandom(attack.outcomes.map(outcome => [outcome, outcome.probability]), random)
    const damage = pickRandom([...outcome.dist], random)
    results[attack.id] = { outcome: outcome.id, damage }
    total += damage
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
