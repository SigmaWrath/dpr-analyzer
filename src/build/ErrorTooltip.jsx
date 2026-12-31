import { useEffect, useState } from 'react'
import { Tooltip } from 'antd'

const TYPING_PAUSE = 400 // milliseconds

// Explains what's wrong with an input while it's focused or hovered over.
// Waits for a pause in typing, because formulas are often invalid until they're finished.
export default function ErrorTooltip({ error, value, style, children }) {
  const [isFocused, setIsFocused] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [checkedValue, setCheckedValue] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setCheckedValue(value), TYPING_PAUSE)
    return () => clearTimeout(timer)
  }, [value])

  return (
    <Tooltip
      title={<div style={{ textAlign: 'center' }}>{error}</div>}
      open={error != '' && value == checkedValue && (isFocused || isHovered)}
    >
      <div
        style={style}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {children}
      </div>
    </Tooltip>
  )
}
