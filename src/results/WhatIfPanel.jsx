import { Button, Flex, Segmented, Tooltip, Typography } from 'antd'
import { UndoOutlined } from '@ant-design/icons'
import { roundToTenth } from '../dpr_core/analyze.js'
import { breakable, formatPercent } from '../format.js'

const { Title } = Typography

const OUTCOME_LABELS = { miss: 'Miss', hit: 'Hit', crit: 'Crit', fail: 'Fail', success: 'Success', skipped: 'Skip' }
const MAX_WHAT_IF_ROWS = 50

// Lets you pick how each attack goes, to see how likely that is and how much damage the round deals.
//   attacks: from listAttacks, with the current picks
// Your picks and their results are blue. Rolls are at the bottom, and use the same dotted line as the graph.
export default function WhatIfPanel({ attacks, picks, onPicksChange, scenario, sample, onRoll, onReset }) {
  return (
    <div className="what-if">
      <Flex align="center" gap={14}>
        <Title level={4} className="what-if-title">What if…</Title>
        {scenario &&
          <div className="what-if-results">
            <span><b>{formatPercent(scenario.probability)}</b> chance</span>
            <span><b>{roundToTenth(scenario.average)}</b> avg</span>
          </div>}
        <Tooltip title="Reset">
          <Button
            aria-label="Reset"
            size="small"
            type="text"
            icon={<UndoOutlined />}
            style={{ marginLeft: 'auto' }}
            disabled={scenario == null && sample == null}
            onClick={onReset}
          />
        </Tooltip>
      </Flex>
      <div className="what-if-attacks">
        {attacks.slice(0, MAX_WHAT_IF_ROWS).map(attack => {
          const picked = attack.outcomes.find(({ id }) => id === picks[attack.id])
          const rolled = sample?.results[attack.id]
          return (
            <div key={attack.id} className="what-if-attack">
              <Flex justify="space-between" gap={12}>
                <div className="what-if-name" title={attack.name}>{attack.name.replace(/ of (?=\d+\)$)/, '\u00a0of\u00a0')}</div>
                {rolled && <b className="what-if-rolled">{rolled.damage}</b>}
              </Flex>
              <Segmented
                block
                size="small"
                className={picked && 'is-picked'}
                aria-label={attack.name}
                value={picked?.id ?? 'any'}
                onChange={id => {
                  const others = Object.fromEntries(Object.entries(picks).filter(([other]) => other !== attack.id))
                  onPicksChange(id === 'any' ? others : { ...others, [attack.id]: id })
                }}
                options={[
                  { value: 'any', label: 'Any' },
                  ...attack.outcomes.map(({ id, probability }) => ({
                    value: id,
                    label: <>{OUTCOME_LABELS[id]} <span className="what-if-chance">{formatPercent(probability)}</span></>,
                    className: rolled?.outcome == id ? 'is-rolled' : '',
                    disabled: probability == 0 && picked?.id != id
                  }))
                ]}
              />
              {picked && picked.average > 0 &&
                <div className="what-if-formula">{picked.formula && `${breakable(picked.formula)}, `}avg. {roundToTenth(picked.average)}</div>}
            </div>
          )
        })}
        {attacks.length > MAX_WHAT_IF_ROWS && <p className="what-if-hint">+{attacks.length - MAX_WHAT_IF_ROWS} more</p>}
      </div>
      <div className="what-if-roll">
        <Tooltip title="Play out a random round">
          <Button type="primary" onClick={onRoll}>Roll</Button>
        </Tooltip>
        {sample && <b className="what-if-total">{sample.total}</b>}
        {sample && <Luck {...sample} />}
      </div>
    </div>
  )
}

// How a roll compares to every other way that the round could have gone, with the picks from when it was rolled
function Luck({ distribution, total, hasPicks }) {
  const damages = Object.entries(distribution)
  if (damages.length == 1) return null // there's nothing else to compare it to

  const chanceOfLess = damages.reduce((sum, [damage, prob]) => Number(damage) < total ? sum + prob : sum, 0)
  return (
    <Tooltip title={`Better than ${formatPercent(chanceOfLess)} of rounds${hasPicks ? ' with the picks you rolled with' : ''}`}>
      <div className="luck">
        <span>Luck</span>
        <div className="luck-track"><div className="luck-dot" style={{ left: `${chanceOfLess * 100}%` }} /></div>
        <span>{formatPercent(chanceOfLess)}</span>
      </div>
    </Tooltip>
  )
}
