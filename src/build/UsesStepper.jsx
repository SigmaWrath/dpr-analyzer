import { Button } from 'antd'
import { MinusOutlined, PlusOutlined } from '@ant-design/icons'

const MAX_USES = 99

// How many times something can be used. 0 means that there's no limit.
export default function UsesStepper({ value, min = 0, disabled, onChange }) {
  return (
    <div className="uses-stepper">
      <Button aria-label="Fewer uses" size="small" type="text" icon={<MinusOutlined />} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} />
      <span aria-live="polite">{value === 0 ? '∞' : `${value}×`}</span>
      <Button aria-label="More uses" size="small" type="text" icon={<PlusOutlined />} disabled={disabled || value === MAX_USES} onClick={() => onChange(value + 1)} />
    </div>
  )
}
