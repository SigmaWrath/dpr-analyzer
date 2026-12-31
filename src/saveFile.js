import { formulaError } from './dpr_core/DiceFormula.js'
import { EFFECTS, isSaveTrigger, needsFormula } from './dpr_core/RiderAttack.js'
import { LANES } from './dpr_core/round.js'

const APP_ID = 'dpr-analyzer'
const VERSION = 2 // version 1 didn't have riders, pools or lanes
const SAVE_TYPES = ['SAVE', 'SAVE HALF']
const HEX_COLOR = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i

// The contents of a save file. `state` is everything needed to restore the analyzer:
//   {title, attacks, riders, pools, laneRiders, acs: {min, max, test}, graphColor, lowColor, isCritFail, input}
// The attacks, riders and pools are described in dpr_core/round.js.
export function serializeState(state) {
  return JSON.stringify({ app: APP_ID, version: VERSION, ...state }, null, 2)
}

export function saveFileName(title) {
  const safeTitle = title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `${safeTitle || 'dpr-analyzer'}.json`
}

// Read a save file back into a state object.
// Throws an error with a user-friendly message if the file isn't valid.
export function parseState(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't valid JSON")
  }
  if (data?.app !== APP_ID) {
    throw new Error("This file wasn't saved from DPR Analyzer")
  }
  if (![1, VERSION].includes(data.version)) {
    throw new Error('This file was saved from a newer version of DPR Analyzer')
  }

  check(typeof data.title === 'string', 'the build title')
  check(Array.isArray(data.attacks), 'the attack list')
  // Files from version 1 only have attacks, which all go in the action lane
  const { riders: riderList = [], pools: poolList = [], laneRiders: laneRiderList = {} } = data
  check(Array.isArray(poolList), 'the pool list')
  const pools = poolList.map(parsePool)
  check(new Set(pools.map(pool => pool.name)).size === pools.length, 'the pool list (repeated names)')
  check(Array.isArray(riderList), 'the rider list')
  const riders = riderList.map((rider, i) => parseRider(rider, i, pools))
  check(new Set(riders.map(rider => rider.name)).size === riders.length, 'the rider list (repeated names)')
  const attacks = data.attacks.map((attack, i) => parseAttack(attack, i, riders))
  check(new Set(attacks.map(attack => attack.name)).size === attacks.length, 'the attack list (repeated names)')

  const laneRiders = {}
  for (const lane of LANES) laneRiders[lane] = parseStack(laneRiderList?.[lane], riders, `the riders of the ${lane} lane`)

  const acs = {}
  for (const key of ['min', 'max', 'test']) {
    const ac = data.acs?.[key]
    check(typeof ac === 'string' && /^\d{0,2}$/.test(ac), `the ${key} AC`)
    acs[key] = ac
  }
  // A lowColor of null means that it automatically matches the graph color. Older files don't have one.
  const { graphColor, lowColor = null } = data
  check(HEX_COLOR.test(graphColor) && (lowColor === null || HEX_COLOR.test(lowColor)), 'the graph color')
  check(typeof data.isCritFail === 'boolean', 'the crit/fail setting')

  return {
    title: data.title,
    attacks,
    riders,
    pools,
    laneRiders,
    acs,
    graphColor,
    lowColor,
    isCritFail: data.isCritFail,
    input: parseInput(data.input),
  }
}

function check(isValid, description) {
  if (!isValid) throw new Error(`This file has a problem with ${description}`)
}

function parseAttack(attack, i, allRiders) {
  const { name, damagef, hitf, times, lane = LANES[0], prone } = attack ?? {}
  check(isName(name), `the name of attack ${i + 1}`)
  check(isFormula(damagef), `the damage formula of "${name}"`)
  check(SAVE_TYPES.includes(hitf) || isFormula(hitf, { isAttackRoll: true }), `the attack roll of "${name}"`)
  check(/^\d+$/.test(times), `the number of attacks for "${name}"`)
  check(LANES.includes(lane), `the lane of "${name}"`)
  check([undefined, 'melee', 'ranged', 'none'].includes(prone), `how "${name}" is affected by a prone target`)
  const isUsable = ({ trigger }) => isSaveTrigger(trigger) === SAVE_TYPES.includes(hitf)
  const riders = parseStack(attack.riders, allRiders.filter(isUsable), `the riders of "${name}"`)
  return { name, damagef, hitf, times: Number(times), lane, riders, ...(prone && { prone }) }
}

// The names of the riders on an attack or a lane, in order of priority
function parseStack(names = [], riders, description) {
  const riderNames = riders.map(({ name }) => name)
  check(Array.isArray(names) && new Set(names).size === names.length && names.every(name => riderNames.includes(name)), description)
  return names
}

function parsePool(pool, i) {
  const { name, tiers } = pool ?? {}
  check(isName(name), `the name of pool ${i + 1}`)
  check(Array.isArray(tiers) && tiers.length > 0, `the pool "${name}"`)
  const parsed = tiers.map(tier => {
    check(typeof tier?.name === 'string' && (tier.name !== '' || tiers.length === 1), `the tiers of "${name}"`)
    check(Number.isInteger(tier.uses) && tier.uses > 0 && tier.uses < 100, `the uses of "${name}"`)
    return { name: tier.name, uses: tier.uses }
  })
  check(new Set(parsed.map(tier => tier.name)).size === tiers.length, `the tiers of "${name}" (repeated names)`)
  return { name, tiers: parsed }
}

function parseRider(rider, i, pools) {
  const { name, trigger, effect, value, uses, isBonusAction, condition = '', save = '', pool = null, values = {} } = rider ?? {}
  check(isName(name), `the name of rider ${i + 1}`)
  check(Object.hasOwn(EFFECTS, trigger), `when "${name}" is used`)
  check(EFFECTS[trigger].includes(effect), `the effect of "${name}"`)
  const isDamage = effect === 'damage'
  check(condition === '' || (isDamage && ['next', 'prone'].includes(condition)), `the condition of "${name}"`)
  check(save === '' || (isDamage && SAVE_TYPES.includes(save)), `the saving throw of "${name}"`)
  check(Number.isInteger(uses) && uses >= 0 && uses < 100, `the uses of "${name}"`)
  check(typeof isBonusAction === 'boolean', `the bonus action setting of "${name}"`)

  const isValue = formula => formula === '' || ((isDamage || effect === 'bonus') && isFormula(formula, { isAttackRoll: effect === 'bonus' }))
  const { tiers } = pools.find(item => item.name === pool) ?? {}
  check(pool === null || tiers, `the pool of "${name}"`)
  const formulas = tiers ? tiers.map(tier => values?.[tier.name] ?? '') : [value]
  check(isValue(value) && formulas.every(isValue), `the formula of "${name}"`)
  check(!needsFormula({ effect, condition }) || formulas.some(formula => formula !== ''), `the formula of "${name}"`)

  return {
    name, trigger, effect, value, uses, isBonusAction, condition, save, pool,
    values: tiers ? Object.fromEntries(tiers.map((tier, t) => [tier.name, formulas[t]])) : {},
  }
}

const isName = name => typeof name === 'string' && name !== '' && name === name.trim()

// The attack that was being typed in. These are free text, so they may be incomplete.
function parseInput(input) {
  const { name, damage, attackRoll, isSave, saveType, times } = input ?? {}
  check([name, damage, attackRoll, times].every(text => typeof text === 'string'), 'the unfinished attack')
  check(typeof isSave === 'boolean' && SAVE_TYPES.includes(saveType), 'the unfinished attack')
  return { name, damage, attackRoll, isSave, saveType, times }
}

function isFormula(formula, options) {
  return typeof formula === 'string' && formulaError(formula, options) === ''
}
