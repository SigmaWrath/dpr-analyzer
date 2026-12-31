import { memo, useEffect, useRef, useState } from 'react'
import { Segmented } from 'antd'
import { DownOutlined, RightOutlined } from '@ant-design/icons'
import { isSaveTrigger } from '../dpr_core/RiderAttack.js'
import { LANES } from '../dpr_core/round.js'
import AttackCard from './AttackCard.jsx'
import AttackForm from './AttackForm.jsx'
import * as state from './buildState.js'
import { EMPTY_ATTACK_INPUT, EMPTY_POOL_INPUT, EMPTY_RIDER_INPUT, inputFromAttack } from './inputs.js'
import PoolForm from './PoolForm.jsx'
import { PoolChip, PoolLabel, RiderChip, RiderLabel } from './RiderChip.jsx'
import RiderForm from './RiderForm.jsx'
import { useDrag, useSlide } from './useDrag.js'

// Glow once, to point out what an action changed
function glow(element, color) {
  const lit = { boxShadow: `0 0 12px ${color}`, borderColor: color }
  element?.animate([{ offset: 0.33, ...lit }, { offset: 0.67, ...lit }], { duration: 800, easing: 'ease-in-out' })
}

// Where you put a round together: a form for attacks, riders and pools on the left, and the round on the right.
export default memo(function BuildView({ build, onChange, input, onInputChange, isCrit }) {
  const [tab, setTab] = useState('attack')
  const [editingAttack, setEditingAttack] = useState(null)
  const [riderInput, setRiderInput] = useState(EMPTY_RIDER_INPUT)
  const [editingRider, setEditingRider] = useState(null)
  const [poolInput, setPoolInput] = useState(EMPTY_POOL_INPUT)
  const [editingPool, setEditingPool] = useState(null)
  const [isPoolForRider, setIsPoolForRider] = useState(false) // whether to go back to the rider form after making a pool
  const [hovered, setHovered] = useState(null) // the name of a rider or pool

  // The other lane isn't needed very often
  const [collapsed, setCollapsed] = useState(() => ({
    other: build.laneRiders.other.length === 0 && !build.attacks.some(attack => attack.lane === 'other'),
  }))
  const expand = name => setCollapsed(current => ({ ...current, [name]: false }))

  const creatorRef = useRef(null)
  const lanesRef = useRef(null)
  const libraryRef = useRef(null)

  const [lastSaved, setLastSaved] = useState(null)
  useEffect(() => {
    if (!lastSaved) return
    const card = [...lanesRef.current.querySelectorAll('[data-attack]')].find(element => element.dataset.attack === lastSaved.name)
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    glow(card?.querySelector('.ant-card'), 'rgba(0, 200, 255, 0.9)')
  }, [lastSaved])

  const focusForm = () => creatorRef.current?.querySelector('input:not([type=radio])')?.focus()
  // Point out that something was put into the form, once it's there
  const showInForm = () => setTimeout(() => {
    focusForm()
    creatorRef.current?.querySelectorAll('.ant-input').forEach(input => glow(input, 'rgba(15, 175, 215, 0.75)'))
  })

  const clearAttack = () => {
    onInputChange(EMPTY_ATTACK_INPUT)
    setEditingAttack(null)
  }
  const submitAttack = attack => {
    const changed = state.saveAttack(build, attack, editingAttack)
    onChange(changed)
    if (editingAttack !== null) clearAttack()
    expand(changed.attacks.find(({ name }) => name === attack.name).lane)
    setLastSaved({ name: attack.name })
  }
  const editAttack = attack => {
    setTab('attack')
    setEditingAttack(attack.name)
    onInputChange(inputFromAttack(attack))
    showInForm()
  }
  const removeAttack = name => {
    onChange(state.removeAttack(build, name))
    if (editingAttack === name) setEditingAttack(null)
  }

  const clearRider = () => {
    setRiderInput(EMPTY_RIDER_INPUT)
    setEditingRider(null)
  }
  const submitRider = rider => {
    onChange(state.saveRider(build, rider, editingRider))
    clearRider()
  }
  const editRider = rider => {
    if (drag.wasDragged()) return
    setTab('rider')
    setEditingRider(rider.name)
    setRiderInput(rider)
    showInForm()
  }
  const deleteRider = name => {
    onChange(state.removeRider(build, name))
    setHovered(null)
    if (editingRider === name) clearRider()
  }

  const clearPool = () => {
    setPoolInput(EMPTY_POOL_INPUT)
    setEditingPool(null)
  }
  const submitPool = pool => {
    onChange(state.savePool(build, pool, editingPool))
    // The rider form might be using the pool that was renamed
    if (editingPool !== null && riderInput.pool === editingPool) setRiderInput(current => ({ ...current, pool: pool.name }))
    if (isPoolForRider) {
      setRiderInput(current => ({ ...current, pool: pool.name, values: { [pool.tiers[0].name]: current.value } }))
      setTab('rider')
    }
    setIsPoolForRider(false)
    clearPool()
  }
  const editPool = pool => {
    if (drag.wasDragged()) return
    setTab('pool')
    setEditingPool(pool.name)
    setIsPoolForRider(false)
    setPoolInput({ name: pool.name, tiers: pool.tiers.map(tier => ({ ...tier, original: tier.name })) })
    showInForm()
  }
  const deletePool = name => {
    onChange(state.removePool(build, name))
    setHovered(null)
    if (editingPool === name) clearPool()
  }

  const drag = useDrag({
    build,
    onChange: changed => {
      onChange(changed)
      for (const lane of LANES) {
        if (changed.attacks.filter(attack => attack.lane === lane).length > build.attacks.filter(attack => attack.lane === lane).length) expand(lane)
        if (changed.laneRiders[lane].length > build.laneRiders[lane].length) expand(lane)
      }
    },
    lanesRef,
    libraryRef,
  })
  const { shown, item, target } = drag
  useSlide(lanesRef)
  useSlide(libraryRef)
  const listed = (kind, name) => ({
    'data-listed': kind,
    'data-name': name,
    'data-flip': `${kind}:${name}`,
    isDragging: item?.kind === kind && item.name === name && target?.listIndex !== undefined,
  })

  const findRider = name => build.riders.find(rider => rider.name === name)
  const isHighlighted = ({ name, pool }) => hovered !== null && (hovered.rider === name || (pool !== null && hovered.pool === pool))
  const hoverRider = name => setHovered(name && { rider: name })
  const showProne = build.riders.some(({ condition }) => condition === 'prone')

  const problemWith = (rider, host) => {
    const lane = host.lane ?? shown.attacks.find(({ name }) => name === host.attack).lane
    if (rider.isBonusAction && lane === 'bonus') return 'This needs your bonus action, which the attack already takes'
    if (rider.trigger === 'crit' && !isCrit) return 'Turn on Evaluate Crit/Fail to use this'
  }

  const riderStack = host => {
    const names = state.getStack(shown, host)
    if (names.length === 0) return null
    return (
      <div className="rider-stack">
        {names.map(name => {
          const rider = findRider(name)
          return (
            <RiderChip
              key={name}
              data-rider={name}
              data-flip={`rider:${name}`}
              rider={rider}
              problem={problemWith(rider, host)}
              isDragging={item?.kind === 'rider' && item.name === name && state.isSameHost(target?.host, host)}
              isHighlighted={isHighlighted(rider)}
              onHover={hoverRider}
              onGrab={event => drag.start(event, { kind: 'rider', name, host, isSave: isSaveTrigger(rider.trigger) })}
              onEdit={() => editRider(rider)}
              onDetach={() => { onChange(state.detachRider(build, name, host)); setHovered(null) }}
            />
          )
        })}
      </div>
    )
  }

  return (
    <div className={`build-view${item ? ' is-dragging-something' : ''}`}>
      <div className="build-side">
        <div className="panel creator" ref={creatorRef}>
          <Segmented
            block
            value={tab}
            onChange={newTab => { setTab(newTab); setIsPoolForRider(false) }}
            options={[{ value: 'attack', label: 'Attack' }, { value: 'rider', label: 'Rider' }, { value: 'pool', label: 'Pool' }]}
          />
          {tab === 'attack' &&
            <AttackForm
              input={input}
              onChange={onInputChange}
              attacks={build.attacks}
              editing={editingAttack}
              onSubmit={submitAttack}
              onClear={clearAttack}
            />}
          {tab === 'rider' &&
            <RiderForm
              input={riderInput}
              onChange={setRiderInput}
              riders={build.riders}
              pools={build.pools}
              editing={editingRider}
              onNewPool={() => { clearPool(); setTab('pool'); setIsPoolForRider(true); setTimeout(focusForm) }}
              onSubmit={submitRider}
              onClear={clearRider}
            />}
          {tab === 'pool' &&
            <PoolForm input={poolInput} onChange={setPoolInput} pools={build.pools} editing={editingPool} onSubmit={submitPool} onClear={clearPool} />}
        </div>
        <div className={`panel library${item?.kind === 'rider' && item.host && !target ? ' is-over' : ''}`}>
          <div className="library-riders" ref={libraryRef}>
            <h4>Riders</h4>
            {shown.riders.map(rider => (
              <RiderChip
                key={rider.name}
                {...listed('rider', rider.name)}
                rider={rider}
                isHighlighted={isHighlighted(rider)}
                onHover={hoverRider}
                onGrab={event => drag.start(event, { kind: 'rider', name: rider.name, host: null, isSave: isSaveTrigger(rider.trigger) })}
                onEdit={() => editRider(rider)}
                onDelete={() => deleteRider(rider.name)}
              />
            ))}
            {build.pools.length > 0 && <h4 className="pools-title">Pools</h4>}
            {shown.pools.map(pool => (
              <PoolChip
                key={pool.name}
                {...listed('pool', pool.name)}
                pool={pool}
                isHighlighted={hovered?.pool === pool.name}
                onHover={name => setHovered(name && { pool: name })}
                onGrab={event => drag.start(event, { kind: 'pool', name: pool.name })}
                onEdit={() => editPool(pool)}
                onDelete={() => deletePool(pool.name)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="lanes" ref={lanesRef} style={{ gridTemplateColumns: LANES.map(name => collapsed[name] ? '44px' : 'minmax(0, 1fr)').join(' ') }}>
        {LANES.map(name => (
          <Lane
            key={name}
            name={name}
            count={shown.attacks.filter(attack => attack.lane === name).length}
            isCollapsed={Boolean(collapsed[name])}
            isTarget={item?.kind === 'rider' ? target?.host?.lane === name : Boolean(collapsed[name]) && target?.lane === name}
            onToggle={() => setCollapsed(current => ({ ...current, [name]: !current[name] }))}
          >
            {riderStack({ lane: name })}
            {name === 'bonus' && state.bonusActionRiders(shown).map(rider => (
              <RiderLabel key={rider.name} rider={rider} className="is-ghost" />
            ))}
            <div className="lane-attacks">
              {shown.attacks.filter(attack => attack.lane === name).map(attack => (
                <AttackCard
                  key={attack.name}
                  attack={attack}
                  isCrit={isCrit}
                  showProne={showProne}
                  isDragging={item?.kind === 'attack' && item.name === attack.name}
                  isEditing={editingAttack === attack.name}
                  isTarget={target?.host?.attack === attack.name}
                  onGrab={event => drag.start(event, { kind: 'attack', name: attack.name })}
                  onEdit={() => editAttack(attack)}
                  onChange={changes => onChange(state.changeAttack(build, attack.name, changes))}
                  onChangeTimes={change => onChange(state.changeTimes(build, attack.name, change))}
                  onRemove={() => removeAttack(attack.name)}
                >
                  {riderStack({ attack: attack.name })}
                </AttackCard>
              ))}
            </div>
          </Lane>
        ))}
      </div>
      {item &&
        <div ref={drag.overlayRef} className="drag-overlay" style={drag.overlay}>
          {item.kind === 'attack' &&
            <AttackCard attack={build.attacks.find(({ name }) => name === item.name)} isOverlay>
              {state.getStack(build, { attack: item.name }).map(name => <RiderLabel key={name} rider={findRider(name)} className="in-overlay" />)}
            </AttackCard>}
          {item.kind === 'rider' && <RiderLabel rider={findRider(item.name)} className="is-overlay" />}
          {item.kind === 'pool' && <PoolLabel pool={build.pools.find(({ name }) => name === item.name)} className="is-overlay" />}
        </div>}
    </div>
  )
})

function Lane({ name, count, isCollapsed, isTarget, onToggle, children }) {
  const label = state.LANE_NAMES[name]
  const classes = ['panel', 'lane', isCollapsed && 'is-collapsed', isTarget && 'is-over']
  return (
    <div className={classes.filter(Boolean).join(' ')} data-lane={name} data-collapsed={isCollapsed}>
      <button type="button" className="lane-header" aria-expanded={!isCollapsed} onClick={onToggle}>
        {isCollapsed ? <RightOutlined /> : <DownOutlined />}
        <span>{label}</span>
        {isCollapsed && count > 0 && <span className="lane-count">{count}</span>}
      </button>
      {!isCollapsed && children}
    </div>
  )
}
