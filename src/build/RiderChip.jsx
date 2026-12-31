import { useDraggable, useDroppable } from '@dnd-kit/core'
import { Button, Dropdown, Tooltip } from 'antd'
import { CloseOutlined, DeleteOutlined, EditOutlined, PlusOutlined, ThunderboltFilled } from '@ant-design/icons'
import { breakable } from '../format.js'
import RiderIcon from './riderIcons.jsx'

// A rider in one line. Its color shows when it's used: on a hit, crit or miss.
//   detail: replaces the number of uses
export function RiderLabel({ rider, detail, actions, className = '', ref, ...props }) {
  const { name, trigger, effect, value, uses, isBonusAction } = rider
  return (
    <div ref={ref} title={value ? `${name}: ${value}` : name} className={`rider-chip is-${trigger} ${className}`} {...props}>
      <RiderIcon effect={effect} />
      <span className="rider-name">{name}</span>
      {value && <span className="rider-value">{effect === 'bonus' && !value.startsWith('-') ? '+' : ''}{breakable(value)}</span>}
      {isBonusAction && <Tooltip title="Takes your bonus action"><ThunderboltFilled /></Tooltip>}
      <span className="rider-uses">{detail ?? (uses === 0 ? '∞' : `${uses}×`)}</span>
      {actions}
    </div>
  )
}

const ChipButton = ({ label, icon, onClick }) => (
  <Tooltip title={label}>
    <Button aria-label={label} size="small" type="text" className="chip-button" icon={icon} onClick={onClick} />
  </Tooltip>
)

// A rider that can be dragged. Without a host, it's in the list of every rider.
//   problem: why it can never be used where it is
export function RiderChip({ rider, problem, host = null, id, dropMark, isHighlighted, onHover, onEdit, onDelete, onDetach }) {
  const data = { kind: 'rider', rider: rider.name, host }
  const { setNodeRef: setDragRef, attributes, listeners, isDragging } = useDraggable({ id, data })
  const { setNodeRef: setDropRef } = useDroppable({ id, data, disabled: host === null })

  const classes = [isDragging && 'is-dragging', isHighlighted && 'is-highlighted', problem && 'is-unusable', dropMark && `drop-${dropMark}`]
  return (
    <RiderLabel
      ref={node => { setDragRef(node); setDropRef(node) }}
      rider={rider}
      {...(problem && { title: problem })}
      className={classes.filter(Boolean).join(' ')}
      onMouseEnter={() => onHover(rider.name)}
      onMouseLeave={() => onHover(null)}
      {...attributes}
      {...listeners}
      actions={host
        ? <ChipButton label="detach" icon={<CloseOutlined />} onClick={onDetach} />
        : <>
            <ChipButton label="edit" icon={<EditOutlined />} onClick={onEdit} />
            <ChipButton label="delete" icon={<DeleteOutlined />} onClick={onDelete} />
          </>}
    />
  )
}

// Adds an existing rider to a stack, or starts a new one
export function AddRiderButton({ riders, stack, onAttach, onCreate }) {
  const items = [
    ...riders.filter(({ name }) => !stack.includes(name)).map(rider => ({
      key: `rider:${rider.name}`,
      label: <span className={`rider-option is-${rider.trigger}`}><RiderIcon effect={rider.effect} /> {rider.name}</span>,
      onClick: () => onAttach(rider.name),
    })),
    { type: 'divider' },
    { key: 'new', icon: <PlusOutlined />, label: 'New rider', onClick: onCreate },
  ]
  return (
    <Dropdown trigger={['click']} menu={{ items: items[0].type === 'divider' ? items.slice(1) : items }}>
      <button type="button" className="add-rider"><PlusOutlined /> Rider</button>
    </Dropdown>
  )
}
