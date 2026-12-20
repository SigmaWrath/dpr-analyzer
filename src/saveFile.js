import { DiceFormula } from './dpr_core/DiceFormula.js'

const APP_ID = 'dpr-analyzer'
const VERSION = 1
const SAVE_TYPES = ['SAVE', 'SAVE HALF']
const HEX_COLOR = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i

// The contents of a save file. `state` is everything needed to restore the analyzer:
//   {title, attacks, acs: {min, max, test}, graphColor, lowColor, isCritFail, input}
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
  if (data.version !== VERSION) {
    throw new Error('This file was saved from a different version of DPR Analyzer')
  }

  check(typeof data.title === 'string', 'the build title')
  check(Array.isArray(data.attacks), 'the attack list')
  const attacks = data.attacks.map(parseAttack)
  check(new Set(attacks.map(attack => attack.name)).size === attacks.length, 'the attack list (repeated names)')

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

function parseAttack(attack, i) {
  const { name, damagef, hitf, times } = attack ?? {}
  check(typeof name === 'string' && name !== '' && name === name.trim(), `the name of attack ${i + 1}`)
  check(isFormula(damagef), `the damage formula of "${name}"`)
  check(SAVE_TYPES.includes(hitf) || isFormula(hitf), `the attack roll of "${name}"`)
  check(/^\d+$/.test(times), `the number of attacks for "${name}"`)
  return { name, damagef, hitf, times: Number(times) }
}

// The attack that was being typed in. These are free text, so they may be incomplete.
function parseInput(input) {
  const { name, damage, attackRoll, isSave, saveType, times } = input ?? {}
  check([name, damage, attackRoll, times].every(text => typeof text === 'string'), 'the unfinished attack')
  check(typeof isSave === 'boolean' && SAVE_TYPES.includes(saveType), 'the unfinished attack')
  return { name, damage, attackRoll, isSave, saveType, times }
}

function isFormula(formula) {
  if (typeof formula !== 'string') return false
  try {
    new DiceFormula(formula)
    return true
  } catch {
    return false
  }
}
