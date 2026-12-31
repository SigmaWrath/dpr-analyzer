import { Button, Input, Segmented, Tooltip } from 'antd'
import { MinusOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { formulaError } from '../dpr_core/DiceFormula.js'
import ErrorTooltip from './ErrorTooltip.jsx'
import { cleanFormula, riderFromInput, riderHasFormula } from './inputs.js'
import RiderIcon from './riderIcons.jsx'

const MAX_USES = 99

const EFFECTS = [['reroll', 'Reroll'], ['bonus', 'Add to the roll'], ['autohit', 'Turn into a hit'], ['damage', 'Deal damage']]

// Creates a rider, or edits one if `editing` is its name
export default function RiderForm({ input, onChange, riders, editing, onSubmit, onClear }) {
  const { name, trigger, effect, value, isBonusAction } = input
  const uses = isBonusAction ? 1 : input.uses
  const change = changes => onChange({ ...input, ...changes })
  const rider = riderFromInput(input)

  const nameError = riders.some(item => item.name === rider.name && item.name !== editing) ? 'Rider name already in use' : ''
  const hasFormula = riderHasFormula(input)
  const valueError = hasFormula && cleanFormula(value) ? formulaError(value.trim(), { isAttackRoll: effect === 'bonus' }) : ''
  const canSubmit = rider.name && !nameError && !valueError && (!hasFormula || rider.value)

  return (
    <form className="creator-form" onSubmit={e => { e.preventDefault(); if (canSubmit) onSubmit(rider) }}>
      <ErrorTooltip error={nameError} value={name}>
        <Input placeholder="Rider name" value={name} status={nameError && 'error'} onChange={e => change({ name: e.target.value })} />
      </ErrorTooltip>
      <Segmented
        block
        className={`trigger-picker is-${trigger}`}
        aria-label="When it's used"
        value={trigger}
        onChange={newTrigger => change({ trigger: newTrigger, effect: newTrigger === 'miss' ? (trigger === 'miss' ? effect : 'reroll') : 'damage' })}
        options={[{ value: 'hit', label: 'Hit' }, { value: 'crit', label: 'Crit' }, { value: 'miss', label: 'Miss' }]}
      />
      {trigger === 'miss' &&
        <Segmented
          block
          className="trigger-picker is-miss"
          aria-label="What it does"
          value={effect}
          onChange={newEffect => change({ effect: newEffect })}
          options={EFFECTS.map(([id, label]) => ({
            value: id,
            label: <Tooltip title={label}><span aria-label={label} className="effect-option"><RiderIcon effect={id} /></span></Tooltip>,
          }))}
        />}
      {hasFormula &&
        <ErrorTooltip error={valueError} value={value}>
          <Input
            placeholder={effect === 'bonus' ? 'Bonus to the roll' : 'Damage formula'}
            value={value}
            status={valueError && 'error'}
            onChange={e => change({ value: e.target.value })}
          />
        </ErrorTooltip>}
      <div className="creator-row">
        <Tooltip title="Uses per round">
          <div className="uses-stepper">
            <Button aria-label="Fewer uses" size="small" type="text" icon={<MinusOutlined />} disabled={isBonusAction || uses === 0} onClick={() => change({ uses: uses - 1 })} />
            <span aria-live="polite">{uses === 0 ? '∞' : `${uses}×`}</span>
            <Button aria-label="More uses" size="small" type="text" icon={<PlusOutlined />} disabled={isBonusAction || uses === MAX_USES} onClick={() => change({ uses: uses + 1 })} />
          </div>
        </Tooltip>
        <Tooltip title="Takes your bonus action">
          <Button
            aria-label="Takes your bonus action"
            aria-pressed={isBonusAction}
            className={isBonusAction ? 'bonus-toggle is-on' : 'bonus-toggle'}
            icon={<ThunderboltOutlined />}
            onClick={() => change({ isBonusAction: !isBonusAction })}
          />
        </Tooltip>
      </div>
      <div className="creator-row creator-buttons">
        <Button htmlType="submit" type="primary" disabled={!canSubmit}>{editing === null ? '+ Add Rider' : 'Save'}</Button>
        <Button color="blue" variant="filled" onClick={onClear}>{editing === null ? 'Clear Input' : 'Cancel'}</Button>
      </div>
    </form>
  )
}
