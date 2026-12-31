import { Button, Card, Flex, Tooltip } from 'antd'
import { DeleteOutlined, EditOutlined, MenuOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons'
import { critVersion } from '../dpr_core/Attack.js'
import { proneEffect } from '../dpr_core/round.js'
import { breakable } from '../format.js'
import { isSave } from './buildState.js'

const CardButton = ({ label, color, icon, onClick }) => (
  <Tooltip title={label}>
    <Button aria-label={label} color={color} variant="link" size="small" shape="circle" className="no-focus-ring" icon={icon} onClick={onClick} />
  </Tooltip>
)

const PRONE_OPTIONS = {
  melee: { label: 'Melee', tooltip: 'Has advantage if the target is prone', next: 'ranged' },
  ranged: { label: 'Ranged', tooltip: 'Has disadvantage if the target is prone', next: 'none' },
  none: { label: 'Standing', tooltip: "The target isn't prone anymore", next: 'melee' },
}

// An attack, with its riders stacked at the bottom.
//   isOverlay: whether it's the copy that follows the pointer while dragging
//   showProne: whether the target can end up prone
export default function AttackCard({
  attack, isCrit, showProne, isOverlay, isDragging, isEditing, isTarget, onGrab, onEdit, onChange, onChangeTimes, onRemove, children
}) {
  const { name, damagef, hitf, times } = attack
  const critDamage = isCrit && !isOverlay ? critVersion(attack) : null
  const prone = PRONE_OPTIONS[proneEffect(attack)]

  const title = (
    <div className="card-title">
      <span className="card-handle"><MenuOutlined /></span>
      <span className="card-name">{name}</span>
    </div>
  )
  const classes = ['attack-card', isDragging && 'is-dragging', isOverlay && 'is-overlay', isEditing && 'is-editing', isTarget && 'is-target', times === 0 && 'is-unused']
  const data = isOverlay ? {} : { 'data-attack': name, 'data-save': isSave(attack), 'data-flip': `attack:${name}` }

  return (
    <div className={classes.filter(Boolean).join(' ')} onPointerDown={onGrab} {...data}>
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
          : <p className="formula">
              <span className="formula-label">Attack Roll: </span><span className="formula-value">{breakable(hitf)}</span>
              {showProne &&
                <Tooltip title={prone.tooltip}>
                  <button type="button" className="prone-toggle" onClick={() => onChange({ prone: prone.next })}>{prone.label}</button>
                </Tooltip>}
            </p>}
        {children}
      </Card>
    </div>
  )
}
