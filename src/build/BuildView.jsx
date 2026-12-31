import { useEffect, useRef, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { Button, Segmented } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { LANES } from '../dpr_core/round.js'
import AttackCard from './AttackCard.jsx'
import AttackForm from './AttackForm.jsx'
import * as state from './buildState.js'
import { EMPTY_ATTACK_INPUT, EMPTY_RIDER_INPUT, inputFromAttack } from './inputs.js'
import { AddRiderButton, RiderChip, RiderLabel } from './RiderChip.jsx'
import RiderForm from './RiderForm.jsx'

const hostKey = host => host.lane ? `lane:${host.lane}` : `attack:${host.attack}`

// Restart a CSS animation
function glow(element, className) {
  element?.classList.remove(className)
  void element?.offsetWidth // force reflow
  element?.classList.add(className)
}

// Where you put a round together: a form for attacks and riders on the left, and the round on the right.
export default function BuildView({ build, onChange, input, onInputChange, isCrit }) {
  const [tab, setTab] = useState('attack')
  const [editingAttack, setEditingAttack] = useState(null)
  const [riderInput, setRiderInput] = useState(EMPTY_RIDER_INPUT)
  const [editingRider, setEditingRider] = useState(null)
  const [newRiderHost, setNewRiderHost] = useState(null) // what a new rider gets attached to
  const [lane, setLane] = useState(LANES[0]) // where new attacks go
  const [hoveredRider, setHoveredRider] = useState(null)
  const creatorRef = useRef(null)
  const lanesRef = useRef(null)

  const [lastSaved, setLastSaved] = useState(null)
  useEffect(() => {
    if (!lastSaved) return
    const card = [...lanesRef.current.querySelectorAll('[data-attack]')].find(element => element.dataset.attack === lastSaved.name)
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    glow(card?.querySelector('.attack-card-tight-fit'), 'glow')
  }, [lastSaved])

  const focusForm = ({ isEditing }) => setTimeout(() => {
    creatorRef.current?.querySelector('input:not([type=radio])')?.focus()
    if (isEditing) glow(creatorRef.current, 'glow-inputs')
  })

  const clearAttack = () => {
    onInputChange(EMPTY_ATTACK_INPUT)
    setEditingAttack(null)
  }
  const submitAttack = attack => {
    onChange(state.saveAttack(build, attack, lane, editingAttack))
    if (editingAttack !== null) clearAttack()
    setLastSaved({ name: attack.name })
  }
  const editAttack = attack => {
    setTab('attack')
    setEditingAttack(attack.name)
    onInputChange(inputFromAttack(attack))
    focusForm({ isEditing: true })
  }
  const removeAttack = name => {
    onChange(state.removeAttack(build, name))
    if (editingAttack === name) setEditingAttack(null)
    if (newRiderHost?.attack === name) setNewRiderHost(null)
  }
  const startAttack = newLane => {
    setLane(newLane)
    setTab('attack')
    if (editingAttack !== null) clearAttack()
    focusForm({ isEditing: false })
  }

  const clearRider = () => {
    setRiderInput(EMPTY_RIDER_INPUT)
    setEditingRider(null)
    setNewRiderHost(null)
  }
  const submitRider = rider => {
    const saved = state.saveRider(build, rider, editingRider)
    onChange(newRiderHost ? state.attachRider(saved, rider.name, newRiderHost) : saved)
    clearRider()
  }
  const editRider = rider => {
    setTab('rider')
    setEditingRider(rider.name)
    setNewRiderHost(null)
    setRiderInput(rider)
    focusForm({ isEditing: true })
  }
  const deleteRider = name => {
    onChange(state.removeRider(build, name))
    if (editingRider === name) clearRider()
  }
  const startRider = host => {
    setTab('rider')
    clearRider()
    setNewRiderHost(host)
    focusForm({ isEditing: false })
  }

  const drag = useDragAndDrop(build, onChange)

  const problemWith = (rider, host) => {
    const lane = host.lane ?? build.attacks.find(({ name }) => name === host.attack).lane
    if (rider.isBonusAction && lane === 'bonus') return 'This needs your bonus action, which the attack already takes'
    if (rider.trigger === 'crit' && !isCrit) return 'Turn on Evaluate Crit/Fail to use this'
  }

  const riderStack = host => {
    const names = state.getStack(build, host)
    const isTarget = state.isSameHost(newRiderHost, host)
    return (
      <div className={`rider-stack${isTarget ? ' is-target' : ''}`}>
        {names.map(name => {
          const id = `chip:${hostKey(host)}:${name}`
          const rider = build.riders.find(rider => rider.name === name)
          return (
            <RiderChip
              key={name}
              id={id}
              rider={rider}
              problem={problemWith(rider, host)}
              host={host}
              dropMark={drag.markFor(id)}
              isHighlighted={hoveredRider === name}
              onHover={setHoveredRider}
              onDetach={() => { onChange(state.detachRider(build, name, host)); setHoveredRider(null) }}
            />
          )
        })}
        <AddRiderButton
          riders={build.riders}
          stack={names}
          onAttach={name => onChange(state.attachRider(build, name, host))}
          onCreate={() => startRider(host)}
        />
      </div>
    )
  }

  return (
    <DndContext {...drag.contextProps}>
      <div className="build-view">
        <div className="build-side">
          <div className="panel creator" ref={creatorRef}>
            <Segmented
              block
              value={tab}
              onChange={setTab}
              options={[{ value: 'attack', label: 'Attack' }, { value: 'rider', label: 'Rider' }]}
            />
            {tab === 'attack'
              ? <AttackForm input={input} onChange={onInputChange} attacks={build.attacks} editing={editingAttack} onSubmit={submitAttack} onClear={clearAttack} />
              : <RiderForm input={riderInput} onChange={setRiderInput} riders={build.riders} editing={editingRider} onSubmit={submitRider} onClear={clearRider} />}
          </div>
          <Library isDropTarget={drag.isOver('library')}>
            {build.riders.map(rider => (
              <RiderChip
                key={rider.name}
                id={`library:${rider.name}`}
                rider={rider}
                isHighlighted={hoveredRider === rider.name}
                onHover={setHoveredRider}
                onEdit={() => editRider(rider)}
                onDelete={() => { deleteRider(rider.name); setHoveredRider(null) }}
              />
            ))}
          </Library>
        </div>
        <div className="lanes" ref={lanesRef}>
          {LANES.map(name => (
            <Lane key={name} name={name} isNext={tab === 'attack' && editingAttack === null && lane === name} isDropTarget={drag.isOver(`lane:${name}`)} onAdd={() => startAttack(name)}>
              {riderStack({ lane: name })}
              {name === 'bonus' && state.bonusActionRiders(build).map(rider => (
                <RiderLabel key={rider.name} rider={rider} className="is-ghost" />
              ))}
              <div className="lane-attacks">
                {build.attacks.filter(attack => attack.lane === name).map(attack => (
                  <AttackCard
                    key={attack.name}
                    attack={attack}
                    isCrit={isCrit}
                    isEditing={editingAttack === attack.name}
                    dropMark={drag.markFor(`attack:${attack.name}`)}
                    onEdit={() => editAttack(attack)}
                    onChangeTimes={change => onChange(state.changeTimes(build, attack.name, change))}
                    onRemove={() => removeAttack(attack.name)}
                  >
                    {!state.isSave(attack) && riderStack({ attack: attack.name })}
                  </AttackCard>
                ))}
              </div>
            </Lane>
          ))}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {drag.active?.kind === 'attack' && <AttackCard attack={build.attacks.find(({ name }) => name === drag.active.attack)} isOverlay />}
        {drag.active?.kind === 'rider' && <RiderLabel rider={build.riders.find(({ name }) => name === drag.active.rider)} className="is-overlay" />}
      </DragOverlay>
    </DndContext>
  )
}

// Every rider in the build. Dropping a rider here takes it off of its attack.
function Library({ isDropTarget, children }) {
  const { setNodeRef } = useDroppable({ id: 'library', data: { kind: 'library' } })
  return (
    <div ref={setNodeRef} className={`panel library${isDropTarget ? ' is-over' : ''}`}>
      <h4>Riders</h4>
      <div className="library-riders">{children}</div>
    </div>
  )
}

function Lane({ name, isNext, isDropTarget, onAdd, children }) {
  const { setNodeRef } = useDroppable({ id: `lane:${name}`, data: { kind: 'lane', lane: name } })
  return (
    <div ref={setNodeRef} className={`panel lane${isDropTarget ? ' is-over' : ''}`} data-lane={name}>
      <div className="lane-header">
        <h4>{state.LANE_NAMES[name]}</h4>
        <Button aria-label={`Add an attack to ${state.LANE_NAMES[name]}`} size="small" type={isNext ? 'primary' : 'default'} icon={<PlusOutlined />} onClick={onAdd}>Attack</Button>
      </div>
      {children}
    </div>
  )
}

// The most specific thing under the pointer is the one that gets dropped on
const SPECIFICITY = ['rider', 'attack', 'lane', 'library']

function useDragAndDrop(build, onChange) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const [active, setActive] = useState(null)
  const [target, setTarget] = useState(null) // {id, mark}
  const pointerY = useRef(0)

  const collisionDetection = args => {
    const dragged = args.active.data.current
    pointerY.current = args.pointerCoordinates?.y ?? 0
    const accepts = { rider: ['rider', 'attack', 'lane', 'library'], attack: ['attack', 'lane'] }[dragged.kind]
    const droppableContainers = args.droppableContainers.filter(({ data }) => accepts.includes(data.current.kind))
    const rank = ({ id }) => SPECIFICITY.indexOf(args.droppableContainers.find(container => container.id === id).data.current.kind)
    return pointerWithin({ ...args, droppableContainers }).sort((a, b) => rank(a) - rank(b)).slice(0, 1)
  }

  // Things of the same kind get reordered, and others go inside
  const findTarget = ({ active, over }) => {
    if (!over || over.id === active.id) return null
    const { kind } = active.data.current
    const { kind: overKind, isSave } = over.data.current
    if (kind === 'rider' && isSave) return null
    const isAfter = pointerY.current > over.rect.top + over.rect.height / 2
    return { id: over.id, mark: kind === overKind ? (isAfter ? 'after' : 'before') : 'inside' }
  }
  const updateTarget = event => {
    const next = findTarget(event)
    setTarget(current => current?.id === next?.id && current?.mark === next?.mark ? current : next)
  }
  const stop = () => {
    setActive(null)
    setTarget(null)
  }

  // What comes after an item, if it gets dropped after that one
  const beforeName = (names, name, mark, dragged) => {
    const others = names.filter(other => other !== dragged)
    return mark === 'before' ? name : others[others.indexOf(name) + 1] ?? null
  }

  const drop = event => {
    const dropped = findTarget(event)
    stop()
    const { active, over } = event
    const dragged = active.data.current
    if (!dropped) {
      // Riders can also be dragged off of an attack
      if (dragged.kind === 'rider' && dragged.host && !over) onChange(state.detachRider(build, dragged.rider, dragged.host))
      return
    }

    const place = over.data.current
    if (dragged.kind === 'attack') {
      const names = build.attacks.filter(attack => attack.lane === place.lane).map(({ name }) => name)
      const before = place.kind === 'attack' ? beforeName(names, place.attack, dropped.mark, dragged.attack) : null
      onChange(state.moveAttack(build, dragged.attack, place.lane, before))
    } else if (place.kind === 'library') {
      if (dragged.host) onChange(state.detachRider(build, dragged.rider, dragged.host))
    } else {
      const host = place.kind === 'rider' ? place.host : place.kind === 'attack' ? { attack: place.attack } : { lane: place.lane }
      const before = place.kind === 'rider' ? beforeName(state.getStack(build, host), place.rider, dropped.mark, dragged.rider) : null
      onChange(state.attachRider(build, dragged.rider, host, { before, from: dragged.host }))
    }
  }

  return {
    active,
    markFor: id => target?.id === id ? target.mark : null,
    isOver: id => target?.id === id,
    contextProps: {
      sensors,
      collisionDetection,
      onDragStart: ({ active }) => setActive(active.data.current),
      onDragMove: updateTarget,
      onDragOver: updateTarget,
      onDragEnd: drop,
      onDragCancel: stop,
    },
  }
}
