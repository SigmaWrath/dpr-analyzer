import { Button, Input, Tooltip } from 'antd'
import { CloseOutlined, PlusOutlined } from '@ant-design/icons'
import ErrorTooltip from './ErrorTooltip.jsx'
import UsesStepper from './UsesStepper.jsx'

// Creates a pool, or edits one if `editing` is its name.
// Pools can have tiers, like spell slots of different levels. The top one is used first.
export default function PoolForm({ input, onChange, pools, editing, onSubmit, onClear }) {
  const { name, tiers } = input
  const changeTier = (index, changes) => onChange({ ...input, tiers: tiers.map((tier, i) => i === index ? { ...tier, ...changes } : tier) })

  const pool = { name: name.trim(), tiers: tiers.map(tier => ({ ...tier, name: tiers.length > 1 ? tier.name.trim() : '' })) }
  const nameError = pools.some(item => item.name === pool.name && item.name !== editing) ? 'Pool name already in use' : ''
  const isRepeated = index => pool.tiers[index].name !== '' && pool.tiers.findIndex(tier => tier.name === pool.tiers[index].name) !== index
  const areTiersValid = tiers.length === 1 || pool.tiers.every((tier, i) => tier.name !== '' && !isRepeated(i))
  const canSubmit = pool.name && !nameError && areTiersValid

  return (
    <form className="creator-form" onSubmit={e => { e.preventDefault(); if (canSubmit) onSubmit(pool) }}>
      <ErrorTooltip error={nameError} value={name}>
        <Input placeholder="Pool name" value={name} status={nameError && 'error'} onChange={e => onChange({ ...input, name: e.target.value })} />
      </ErrorTooltip>
      {tiers.map((tier, i) => (
        <div key={i} className="creator-row">
          {tiers.length > 1 &&
            <Input
              className="creator-grow"
              placeholder={i === 0 ? 'Best tier' : 'Next tier'}
              value={tier.name}
              status={isRepeated(i) && 'error'}
              onChange={e => changeTier(i, { name: e.target.value })}
            />}
          <UsesStepper value={tier.uses} min={1} onChange={uses => changeTier(i, { uses })} />
          {tiers.length > 1
            ? <Button aria-label="Remove tier" type="text" size="small" icon={<CloseOutlined />} onClick={() => onChange({ ...input, tiers: tiers.toSpliced(i, 1) })} />
            : <Tooltip title="Add a tier, like a lower spell slot">
                <Button aria-label="Add a tier" icon={<PlusOutlined />} onClick={() => onChange({ ...input, tiers: [...tiers, { name: '', uses: 1 }] })}>Tier</Button>
              </Tooltip>}
        </div>
      ))}
      {tiers.length > 1 &&
        <Button size="small" type="text" className="add-tier" icon={<PlusOutlined />} onClick={() => onChange({ ...input, tiers: [...tiers, { name: '', uses: 1 }] })}>Tier</Button>}
      <div className="creator-row creator-buttons">
        <Button htmlType="submit" type="primary" disabled={!canSubmit}>{editing === null ? '+ Add Pool' : 'Save'}</Button>
        <Button color="blue" variant="filled" onClick={onClear}>{editing === null ? 'Clear Input' : 'Cancel'}</Button>
      </div>
    </form>
  )
}
