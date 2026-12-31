import { Fragment } from 'react'
import { Button, Tooltip } from 'antd'
import { CloseOutlined, DeleteOutlined, EditOutlined, ThunderboltFilled } from '@ant-design/icons'
import { breakable } from '../format.js'
import RiderIcon from './riderIcons.jsx'

const CONDITION_NAMES = { next: 'Advantage on the next attack', prone: 'Knocks the target prone' }

// A rider. Its color shows when it's used.
//   detail: replaces the number of uses
export function RiderLabel({ rider, detail, actions, className = '', ...props }) {
  const { name, trigger, effect, uses, isBonusAction, condition, save, pool } = rider
  const formulas = pool === null ? [rider.value] : Object.values(rider.values)
  const value = formulas.filter(Boolean).join(' / ')
  return (
    <div title={value ? `${name}: ${value}` : name} className={`rider-chip is-${trigger} ${className}`} {...props}>
      <RiderIcon type={condition && !value ? condition : effect} />
      <span className="rider-text">
        <span className="rider-name">{name}</span>
        {value && <> <span className="rider-value">{effect === 'bonus' && !value.startsWith('-') ? '+' : ''}{breakable(value)}</span></>}
      </span>
      {condition && value && <Tooltip title={CONDITION_NAMES[condition]}><span className="rider-mark"><RiderIcon type={condition} /></span></Tooltip>}
      {save && <Tooltip title={save === 'SAVE HALF' ? 'Save for half' : 'Saving throw'}><span className="rider-mark"><RiderIcon type="save" /></span></Tooltip>}
      {isBonusAction && <Tooltip title="Takes your bonus action"><ThunderboltFilled /></Tooltip>}
      <span className="rider-uses">
        {detail ?? (pool !== null ? <Tooltip title={pool}><span><RiderIcon type="pool" /></span></Tooltip> : uses === 0 ? '∞' : `${uses}×`)}
      </span>
      {actions}
    </div>
  )
}

const ChipButton = ({ label, icon, onClick }) => (
  <Tooltip title={label}>
    <Button aria-label={label} size="small" type="text" className="chip-button" icon={icon} onClick={e => { e.stopPropagation(); onClick() }} />
  </Tooltip>
)

const EditButtons = ({ onEdit, onDelete }) => (
  <>
    <ChipButton label="edit" icon={<EditOutlined />} onClick={onEdit} />
    <ChipButton label="delete" icon={<DeleteOutlined />} onClick={onDelete} />
  </>
)

// A rider that can be dragged, or clicked to edit it. With onDelete, it's in the list of every rider.
//   problem: why it can never be used where it is
export function RiderChip({ rider, problem, isDragging, isHighlighted, onHover, onGrab, onEdit, onDelete, onDetach, ...props }) {
  const classes = ['is-draggable', isDragging && 'is-dragging', isHighlighted && 'is-highlighted', problem && 'is-unusable']
  return (
    <RiderLabel
      rider={rider}
      {...(problem && { title: problem })}
      className={classes.filter(Boolean).join(' ')}
      onMouseEnter={() => onHover(rider.name)}
      onMouseLeave={() => onHover(null)}
      onPointerDown={onGrab}
      onClick={onEdit}
      actions={onDelete
        ? <EditButtons onEdit={onEdit} onDelete={onDelete} />
        : <ChipButton label="detach" icon={<CloseOutlined />} onClick={onDetach} />}
      {...props}
    />
  )
}

export function PoolLabel({ pool, actions, className = '', ...props }) {
  const { name, tiers } = pool
  return (
    <div className={`rider-chip is-pool ${className}`} {...props}>
      <RiderIcon type="pool" />
      <span className="rider-text">
        <span className="rider-name">{name}</span>
        {tiers.map((tier, i) => (
          <Fragment key={tier.name}> <span className="rider-value">{tier.name} {tier.uses}×{i < tiers.length - 1 && ','}</span></Fragment>
        ))}
      </span>
      {actions}
    </div>
  )
}

export function PoolChip({ pool, isDragging, isHighlighted, onHover, onGrab, onEdit, onDelete, ...props }) {
  const classes = ['is-draggable', isDragging && 'is-dragging', isHighlighted && 'is-highlighted']
  return (
    <PoolLabel
      pool={pool}
      className={classes.filter(Boolean).join(' ')}
      onMouseEnter={() => onHover(pool.name)}
      onMouseLeave={() => onHover(null)}
      onPointerDown={onGrab}
      onClick={onEdit}
      actions={<EditButtons onEdit={onEdit} onDelete={onDelete} />}
      {...props}
    />
  )
}
