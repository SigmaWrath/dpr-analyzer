// Lets a long formula wrap after each + or -
export const breakable = formula => formula.replace(/[+-]/g, '$&\u200B')

// Format a probability to one decimal place, without rounding unlikely results to 0% or likely ones to 100%
export function formatPercent(probability) {
  const percent = Math.round(probability * 1000) / 10
  if (percent == 0 && probability > 1e-12) return '<0.1%'
  if (percent == 100 && probability < 1 - 1e-9) return '>99.9%'
  return `${percent}%`
}
