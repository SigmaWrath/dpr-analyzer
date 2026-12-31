// What's typed into the attack and rider forms

export const EMPTY_ATTACK_INPUT = { name: '', damage: '', attackRoll: '', isSave: false, saveType: 'SAVE', times: '' }
export const EMPTY_RIDER_INPUT = { name: '', trigger: 'hit', effect: 'damage', value: '', uses: 1, isBonusAction: false }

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

export const riderFromInput = input => ({
  ...input,
  name: input.name.trim(),
  value: riderHasFormula(input) ? cleanFormula(input.value) : '',
  uses: input.isBonusAction ? 1 : input.uses, // there's only one bonus action
})
