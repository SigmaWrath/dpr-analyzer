import { Button, Dropdown, Input, Segmented, Space, Tooltip } from 'antd'
import { PlusOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { formulaError } from '../dpr_core/DiceFormula.js'
import { EFFECTS, needsFormula } from '../dpr_core/RiderAttack.js'
import ErrorTooltip from './ErrorTooltip.jsx'
import { cleanFormula, riderFromInput, riderHasFormula } from './inputs.js'
import RiderIcon from './riderIcons.jsx'
import UsesStepper from './UsesStepper.jsx'

const TRIGGERS = [
  ['hit', 'Hit', 'When an attack hits'],
  ['crit', 'Crit', 'When an attack crits'],
  ['miss', 'Miss', 'When an attack misses'],
  ['fail', 'Fail', 'When the target fails a saving throw attack'],
  ['success', 'Save', 'When the target succeeds against a saving throw attack'],
]
const EFFECT_NAMES = { reroll: 'Reroll', bonus: 'Add to the roll', autohit: 'Turn into a hit', damage: 'Deal damage' }
const CONDITIONS = [
  ['', 'None', 'Only damage'],
  ['next', 'Advantage', 'On your next attack roll'],
  ['prone', 'Prone', 'Melee attacks have advantage from now on, and ranged ones have disadvantage'],
]

const withTooltips = options => options.map(([value, label, tooltip]) => ({ value, label: <Tooltip title={tooltip}><span className="option">{label}</span></Tooltip> }))

// Creates a rider, or edits one if `editing` is its name
export default function RiderForm({ input, onChange, riders, pools, editing, onNewPool, onSubmit, onClear }) {
  const { name, trigger, effect, isBonusAction, condition } = input
  const change = changes => onChange({ ...input, ...changes })
  const rider = riderFromInput(input, pools)
  const pool = pools.find(item => item.name === rider.pool)

  const nameError = riders.some(item => item.name === rider.name && item.name !== editing) ? 'Rider name already in use' : ''
  const errorIn = formula => cleanFormula(formula) ? formulaError(formula.trim(), { isAttackRoll: effect === 'bonus' }) : ''

  // One formula for each tier of its pool, or just one
  const formulas = !riderHasFormula(input) ? [] : pool
    ? pool.tiers.map(tier => ({ tier: tier.name, text: input.values[tier.name] ?? '', onText: text => change({ values: { ...input.values, [tier.name]: text } }) }))
    : [{ text: input.value, onText: value => change({ value }) }]
  const isFilledIn = !needsFormula(rider) || formulas.some(({ text }) => cleanFormula(text))
  const canSubmit = rider.name && !nameError && isFilledIn && formulas.every(({ text }) => !errorIn(text))
  const placeholder = effect === 'bonus' ? 'Bonus to the roll' : condition ? 'Damage formula (optional)' : 'Damage formula'

  const changeTrigger = newTrigger => change({
    trigger: newTrigger,
    effect: EFFECTS[newTrigger].includes(effect) && EFFECTS[trigger].length > 1 ? effect : EFFECTS[newTrigger][0],
  })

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
        onChange={changeTrigger}
        options={withTooltips(TRIGGERS)}
      />
      {EFFECTS[trigger].length > 1 &&
        <Segmented
          block
          className={`trigger-picker is-${trigger}`}
          aria-label="What it does"
          value={effect}
          onChange={newEffect => change({ effect: newEffect })}
          options={EFFECTS[trigger].map(id => ({
            value: id,
            label: <Tooltip title={EFFECT_NAMES[id]}><span aria-label={EFFECT_NAMES[id]} className="option"><RiderIcon type={id} /></span></Tooltip>,
          }))}
        />}
      {formulas.map(({ tier, text, onText }) => (
        <ErrorTooltip key={tier ?? ''} error={errorIn(text)} value={text}>
          <Space.Compact block>
            {tier && <Space.Addon className="tier-label">{tier}</Space.Addon>}
            <Input placeholder={placeholder} value={text} status={errorIn(text) && 'error'} onChange={e => onText(e.target.value)} />
          </Space.Compact>
        </ErrorTooltip>
      ))}
      {effect === 'damage' &&
        <Segmented block aria-label="Condition" value={condition} onChange={value => change({ condition: value })} options={withTooltips(CONDITIONS)} />}
      <div className="creator-row">
        <UsesControl rider={rider} input={input} pools={pools} onChange={change} onNewPool={onNewPool} />
        {effect === 'damage' && <SaveButton rider={rider} onChange={save => change({ save })} />}
        <Tooltip title="Takes your bonus action">
          <Button
            aria-label="Takes your bonus action"
            aria-pressed={isBonusAction}
            className={isBonusAction ? 'toggle is-bonus' : 'toggle'}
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

// A rider's own uses, or the pool that it shares
function UsesControl({ rider, input, pools, onChange, onNewPool }) {
  const items = [
    { key: 'own', label: 'Its own uses', onClick: () => onChange({ pool: null }) },
    ...pools.map(({ name }) => ({ key: `pool:${name}`, icon: <RiderIcon type="pool" />, label: name, onClick: () => onChange({ pool: name }) })),
    { type: 'divider' },
    { key: 'new', icon: <PlusOutlined />, label: 'New pool', onClick: onNewPool },
  ]
  const menu = { items, selectable: true, selectedKeys: [rider.pool === null ? 'own' : `pool:${rider.pool}`] }
  return (
    <div className="uses-control">
      {rider.pool === null &&
        <Tooltip title="Uses per round">
          <div><UsesStepper value={rider.uses} disabled={input.isBonusAction} onChange={uses => onChange({ uses })} /></div>
        </Tooltip>}
      <Dropdown trigger={['click']} menu={menu}>
        {rider.pool === null
          ? <Button aria-label="Share uses" title="Share uses with other riders" className="toggle" icon={<RiderIcon type="pool" />} />
          : <Button className="toggle pool-button is-on" icon={<RiderIcon type="pool" />}><span>{rider.pool}</span></Button>}
      </Dropdown>
    </div>
  )
}

// Whether the target gets a saving throw
function SaveButton({ rider, onChange }) {
  const { condition, save } = rider
  const options = condition
    ? [['', 'No saving throw'], ['SAVE', `Saving throw against ${condition === 'prone' ? 'being knocked prone' : 'the advantage'}`]]
    : [['', 'No saving throw'], ['SAVE', 'No damage on success'], ['SAVE HALF', 'Half damage on success']]
  return (
    <Dropdown
      trigger={['click']}
      menu={{ items: options.map(([key, label]) => ({ key, label })), selectable: true, selectedKeys: [save], onClick: ({ key }) => onChange(key) }}
    >
      <Button aria-label="Saving throw" title="Saving throw" className={save ? 'toggle is-on' : 'toggle'} icon={<RiderIcon type="save" />}>{save === 'SAVE HALF' ? '½' : null}</Button>
    </Dropdown>
  )
}
