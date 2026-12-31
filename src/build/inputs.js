// What's typed into the attack and rider forms

export const EMPTY_ATTACK_INPUT = { name: '', damage: '', attackRoll: '', isSave: false, saveType: 'SAVE', times: '' }
export const EMPTY_RIDER_INPUT = {
  name: '', trigger: 'hit', effect: 'damage', value: '', uses: 1, isBonusAction: false, condition: '', save: '', pool: null, values: {},
}
export const EMPTY_POOL_INPUT = { name: '', tiers: [{ name: '', uses: 1 }] }

const SPACES = /[\s\u00A0\u200B-\u200D\uFEFF]/g
export const cleanFormula = formula => formula.replace(SPACES, '')

export const attackFromInput = ({ name, damage, attackRoll, isSave, saveType, times }) => ({
  name: name.trim(),
  damagef: cleanFormula(damage),
  hitf: isSave ? saveType : cleanFormula(attackRoll),
  times: Number(times),
})

export const inputFromAttack = ({ name, damagef, hitf, times }) => {
  const isSave = hitf.includes('SAVE')
  return { name, damage: damagef, attackRoll: isSave ? '' : hitf, isSave, saveType: isSave ? hitf : 'SAVE', times: String(times) }
}

export const riderHasFormula = ({ effect }) => effect === 'damage' || effect === 'bonus'

// Leaves out everything that doesn't apply to this kind of rider
export const riderFromInput = (input, pools) => {
  const { trigger, effect, isBonusAction } = input
  const pool = pools.find(({ name }) => name === input.pool)
  const isDamage = effect === 'damage'
  const formula = text => riderHasFormula(input) ? cleanFormula(text ?? '') : ''
  return {
    name: input.name.trim(),
    trigger,
    effect,
    value: pool ? '' : formula(input.value),
    uses: isBonusAction ? 1 : input.uses, // there's only one bonus action
    isBonusAction,
    condition: isDamage ? input.condition : '',
    save: isDamage ? (input.condition && input.save ? 'SAVE' : input.save) : '',
    pool: pool ? pool.name : null,
    values: pool ? Object.fromEntries(pool.tiers.map(({ name }) => [name, formula(input.values[name])])) : {},
  }
}
