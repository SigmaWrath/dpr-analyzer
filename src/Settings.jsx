import { useState } from 'react'
import { Badge, Button, Checkbox, ColorPicker, Input, Segmented, Space } from 'antd'
import { CheckOutlined } from '@ant-design/icons'
import ErrorTooltip from './build/ErrorTooltip.jsx'
import { partnerColor } from './colors.js'

// A labeled box for a 2-digit AC
function ACInput({ label, status, value, onChange, style }) {
  return (
    <Space.Compact className="ac-input" style={{ display: 'flex', ...style }}>
      <Space.Addon>{label}</Space.Addon>
      <Input
        count={AC_COUNT}
        status={status}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      />
    </Space.Compact>
  )
}

const AC_COUNT = {
  max: 2,
  exceedFormatter: (txt, { max }) => txt.replace(/\D/g, '').slice(0, max)
}

// Picks both graph colors: the main one, and the one that the 3D graph blends into at its low end.
// When lowColor is null, it automatically matches the main color.
function GraphColorPicker({ graphColor, lowColor, setGraphColor, setLowColor }) {
  const [editing, setEditing] = useState('main')
  const shownLowColor = lowColor ?? partnerColor(graphColor)

  return (
    <ColorPicker
      value={editing=='main' ? graphColor : shownLowColor}
      onChange={c => (editing=='main' ? setGraphColor : setLowColor)(c.toHexString())}
      panelRender={panel => (
        <div>
          <Segmented
            block
            size="small"
            style={{ marginBottom: 12 }}
            value={editing}
            onChange={setEditing}
            options={[
              { value: 'low', label: '3D Secondary' },
              { value: 'main', label: 'Main' },
            ]}
          />
          {panel}
          <Checkbox
            style={{ marginTop: 12 }}
            checked={lowColor==null}
            onChange={e => setLowColor(e.target.checked ? null : shownLowColor)}
          >
            Auto-match 3D Secondary
          </Checkbox>
        </div>
      )}
    >
      <Button aria-label="Graph Color" className="graph-color-button">
        <span style={{
          width: 22,
          height: 22,
          borderRadius: 4,
          background: `linear-gradient(225deg, ${graphColor} 50%, ${shownLowColor} 50%)`
        }} />
        <span className="graph-color-label">Graph Color</span>
      </Button>
    </ColorPicker>
  )
}

export default function Settings({
  acs, onACsChange, graphColor, lowColor, setGraphColor, setLowColor, isCrit, setIsCrit, canAnalyze, isStale, isLoading, onAnalyze
}) {
  const acError = acs.min !== '' && acs.max !== '' && Number(acs.min) >= Number(acs.max) && 'error'
  const setAC = key => value => onACsChange({ ...acs, [key]: value })

  return (
    <div className="settings">
      <div className="settings-row">
        <GraphColorPicker graphColor={graphColor} lowColor={lowColor} setGraphColor={setGraphColor} setLowColor={setLowColor} />
        <Checkbox checked={isCrit} onChange={e => setIsCrit(e.target.checked)}>Evaluate Crit/Fail</Checkbox>
        <Badge dot={isStale} offset={[-4, 4]} title="The build changed since it was analyzed">
          <Button color="green" variant="solid" icon={<CheckOutlined />} disabled={!canAnalyze} loading={isLoading} onClick={onAnalyze}>Analyze</Button>
        </Badge>
      </div>
      <div className="settings-row">
        <ErrorTooltip error={acError ? 'Min AC must be lower than Max AC' : ''} value={acs.min}>
          <ACInput label="Min AC" status={acError} value={acs.min} onChange={setAC('min')} />
        </ErrorTooltip>
        <ErrorTooltip error={acError ? 'Max AC must be greater than Min AC' : ''} value={acs.max}>
          <ACInput label="Max AC" status={acError} value={acs.max} onChange={setAC('max')} />
        </ErrorTooltip>
        <ACInput label="Test AC" value={acs.test} onChange={setAC('test')} />
      </div>
    </div>
  )
}
