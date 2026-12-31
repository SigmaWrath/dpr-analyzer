import { Button, ConfigProvider, Input, Select, Switch } from 'antd'
import { formulaError } from '../dpr_core/DiceFormula.js'
import { LANES } from '../dpr_core/round.js'
import { isIdentical, LANE_NAMES } from './buildState.js'
import ErrorTooltip from './ErrorTooltip.jsx'
import { attackFromInput, cleanFormula } from './inputs.js'

const SWITCH_THEME = { components: { Switch: { colorPrimary: '#018689ff', colorPrimaryHover: '#07a7aaff' } } }

// Creates an attack, or edits one if `editing` is its name
export default function AttackForm({ input, onChange, lane, onLaneChange, attacks, editing, onSubmit, onClear }) {
  const { name, damage, attackRoll, isSave, saveType, times } = input
  const change = changes => onChange({ ...input, ...changes })
  const attack = attackFromInput(input)

  // Adding an identical attack is fine, since it just increases the count
  const isTaken = attacks.some(item => item.name === attack.name && item.name !== editing && (editing !== null || item.lane !== lane || !isIdentical(item, attack)))
  const nameError = isTaken ? 'Attack name already in use' : ''
  // Empty boxes aren't errors
  const damageError = cleanFormula(damage) && formulaError(damage.trim())
  const toHitError = cleanFormula(attackRoll) && formulaError(attackRoll.trim(), { isAttackRoll: true })

  const isFilledIn = attack.name && attack.damagef && attack.hitf && times !== ''
  const canSubmit = isFilledIn && !nameError && !damageError && (isSave || !toHitError)
  const submit = () => canSubmit && onSubmit(attack)

  return (
    <form className="creator-form" onSubmit={e => { e.preventDefault(); submit() }}>
      <ErrorTooltip error={nameError} value={name}>
        <Input placeholder="Attack name" value={name} status={nameError && 'error'} onChange={e => change({ name: e.target.value })} />
      </ErrorTooltip>
      <ErrorTooltip error={damageError} value={damage}>
        <Input placeholder="Damage formula" value={damage} status={damageError && 'error'} onChange={e => change({ damage: e.target.value })} />
      </ErrorTooltip>
      <div className="creator-row">
        {isSave
          ? <Select
              className="creator-grow"
              variant="filled"
              value={saveType}
              onChange={value => change({ saveType: value })}
              options={[
                { value: 'SAVE', label: 'No damage on success' },
                { value: 'SAVE HALF', label: 'Half damage on success' },
              ]}
            />
          : <ErrorTooltip error={toHitError} value={attackRoll} style={{ flex: 1, minWidth: 0 }}>
              <Input
                placeholder="Attack roll formula"
                value={attackRoll}
                status={toHitError && 'error'}
                onChange={e => change({ attackRoll: e.target.value })}
              />
            </ErrorTooltip>}
        <ConfigProvider theme={SWITCH_THEME}>
          <Switch checked={isSave} onChange={value => change({ isSave: value })} checkedChildren="Saving Throw" unCheckedChildren="Attack Roll" />
        </ConfigProvider>
      </div>
      <div className="creator-row">
        <Input
          className="creator-grow"
          placeholder="# of attacks"
          value={times}
          maxLength={3}
          onChange={e => change({ times: e.target.value.replace(/\D/g, '') })}
        />
        <Select
          className="creator-grow"
          aria-label="Lane"
          value={lane}
          onChange={onLaneChange}
          options={LANES.map(name => ({ value: name, label: LANE_NAMES[name] }))}
        />
      </div>
      <div className="creator-row creator-buttons">
        <Button htmlType="submit" type="primary" disabled={!canSubmit}>{editing === null ? '+ Add Attack' : 'Save'}</Button>
        <Button color="blue" variant="filled" onClick={onClear}>{editing === null ? 'Clear Input' : 'Cancel'}</Button>
      </div>
    </form>
  )
}
