import { Button } from 'antd'
import { EditOutlined } from '@ant-design/icons'
import { RiderLabel } from '../build/RiderChip.jsx'
import { LANES } from '../dpr_core/round.js'
import { breakable } from '../format.js'
import { LANE_NAMES } from '../build/buildState.js'

// The round that was analyzed, in order. Each rider shows how many times it's used in an average round.
export default function RoundSummary({ build, uses, isStale, onEdit }) {
  const { attacks, riders, laneRiders } = build
  const chips = names => names.map(name => {
    const average = uses[name] ?? 0
    return (
      <RiderLabel
        key={name}
        rider={riders.find(rider => rider.name === name)}
        detail={<span title="Average uses per round">{average.toFixed(2)}×</span>}
      />
    )
  })

  return (
    <div className="summary">
      <div className="summary-header">
        <h4>Round</h4>
        {isStale && <span className="stale-tag">Out of date</span>}
        <Button size="small" icon={<EditOutlined />} onClick={onEdit}>Edit</Button>
      </div>
      <div className="summary-lanes">
        {LANES.map(lane => {
          const laneAttacks = attacks.filter(attack => attack.lane === lane && attack.times > 0)
          if (laneAttacks.length === 0) return null
          return (
            <section key={lane}>
              <h5>{LANE_NAMES[lane]}</h5>
              {chips(laneRiders[lane])}
              {laneAttacks.map(({ name, damagef, hitf, times, riders: stack }) => (
                <div key={name} className="summary-attack">
                  <div className="summary-attack-title"><b>{name}</b><span>x{times}</span></div>
                  <div className="summary-formulas">
                    <span>{breakable(damagef)}</span>
                    <span>{{ 'SAVE': 'Save', 'SAVE HALF': 'Save for half' }[hitf] ?? breakable(hitf)}</span>
                  </div>
                  {chips(stack)}
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}
