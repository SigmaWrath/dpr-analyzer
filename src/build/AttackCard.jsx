import { useDraggable, useDroppable } from '@dnd-kit/core'
import { Button, Card, Flex, Tooltip } from 'antd'
import { DeleteOutlined, EditOutlined, MenuOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons'
import { critVersion } from '../dpr_core/Attack.js'
import { breakable } from '../format.js'
import { isSave } from './buildState.js'

const CardButton = ({ label, color, icon, onClick }) => (
  <Tooltip title={label}>
    <Button aria-label={label} color={color} variant="link" size="small" shape="circle" className="no-focus-ring" icon={icon} onClick={onClick} />
  </Tooltip>
)

// An attack, with its riders stacked at the bottom.
//   isOverlay: whether it's the copy that follows the pointer while dragging
export default function AttackCard({ attack, isCrit, isOverlay, isEditing, dropMark, onEdit, onChangeTimes, onRemove, children }) {
  const { name, damagef, hitf, times } = attack
  const id = isOverlay ? 'overlay' : `attack:${name}`
  const data = { kind: 'attack', attack: name, lane: attack.lane, isSave: isSave(attack) }
  const { setNodeRef: setDragRef, attributes, listeners, isDragging } = useDraggable({ id, data, disabled: isOverlay })
  const { setNodeRef: setDropRef } = useDroppable({ id, data, disabled: isOverlay })
  const critDamage = isCrit && !isOverlay ? critVersion(attack) : null

  const title = (
    <div className="card-title">
      <span className="card-handle" {...attributes} {...listeners} aria-label={`Move ${name}`}><MenuOutlined /></span>
      <span className="card-name">{name}</span>
    </div>
  )
  const classes = ['attack-card', isDragging && 'is-dragging', isOverlay && 'is-overlay', isEditing && 'is-editing', times === 0 && 'is-unused', dropMark && `drop-${dropMark}`]

  return (
    <div ref={node => { setDragRef(node); setDropRef(node) }} className={classes.filter(Boolean).join(' ')} data-attack={name}>
      <Card
        className="attack-card-tight-fit"
        size="small"
        title={title}
        extra={
          <Flex align="center" gap={2}>
            <CardButton label="edit" color="blue" icon={<EditOutlined />} onClick={onEdit} />
            <CardButton label="increase" color="cyan" icon={<PlusOutlined />} onClick={() => onChangeTimes(1)} />
            <span className="card-times">x{times}</span>
            <CardButton label="decrease" color="cyan" icon={<MinusOutlined />} onClick={() => onChangeTimes(-1)} />
            <CardButton label="remove" color="danger" icon={<DeleteOutlined />} onClick={onRemove} />
          </Flex>
        }
      >
        <p className="formula">
          <span className="formula-label">Damage: </span>
          {critDamage
            ? <Tooltip title={`Crit: ${breakable(critDamage)}`}><span className="formula-value has-crit-version">{breakable(damagef)}</span></Tooltip>
            : <span className="formula-value">{breakable(damagef)}</span>}
        </p>
        {isSave(attack)
          ? <p className="formula formula-label">Saving Throw: 50%, <i>{hitf.includes('HALF') ? 'half' : 'none'}</i> on success</p>
          : <p className="formula"><span className="formula-label">Attack Roll: </span><span className="formula-value">{breakable(hitf)}</span></p>}
        {children}
      </Card>
    </div>
  )
}
