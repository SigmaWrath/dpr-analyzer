// Distributions are Maps of {value: probability}

export function addProbability(dist, value, probability) {
  dist.set(value, (dist.get(value) ?? 0) + probability)
}

// Distribution of the sum of two independent rolls
export function addDists(dist1, dist2) {
  if (dist1.size === 0 || dist2.size === 0) return new Map()

  const values1 = [...dist1.keys()]
  const values2 = [...dist2.keys()]
  const probs1 = Float64Array.from(dist1.values())
  const probs2 = Float64Array.from(dist2.values())
  const min1 = values1.reduce((a, b) => Math.min(a, b))
  const min2 = values2.reduce((a, b) => Math.min(a, b))
  const max1 = values1.reduce((a, b) => Math.max(a, b))
  const max2 = values2.reduce((a, b) => Math.max(a, b))
  const span = max1 + max2 - min1 - min2 + 1
  const result = new Map()

  // Values that are very spread out (like 0 and 1000000) would waste memory in an array
  if (span > 1000 + values1.length * values2.length) {
    for (const [value1, prob1] of dist1) {
      for (const [value2, prob2] of dist2) {
        addProbability(result, value1 + value2, prob1 * prob2)
      }
    }
    return result
  }

  // Otherwise, add up in arrays. This is the slowest step of the analysis, and
  // arrays are many times faster than updating a Map.
  const offsets2 = Int32Array.from(values2, value => value - min2)
  const sums = new Float64Array(span)
  const isPossible = new Uint8Array(span)
  for (let i = 0; i < values1.length; i++) {
    const offset1 = values1[i] - min1
    const prob1 = probs1[i]
    for (let j = 0; j < offsets2.length; j++) {
      const index = offset1 + offsets2[j]
      sums[index] += prob1 * probs2[j]
      isPossible[index] = 1
    }
  }
  for (let i = 0; i < span; i++) {
    if (isPossible[i]) result.set(min1 + min2 + i, sums[i])
  }
  return result
}

// Shift every value by a constant
export function addConstant(dist, constant) {
  return new Map([...dist].map(([value, prob]) => [value + constant, prob]))
}

// Distribution of the highest of several identical rolls
export function bestOf(dist, rolls) {
  const result = new Map()
  let below = 0 // chance of one roll being lower than the current value
  for (const [value, prob] of [...dist].sort((a, b) => a[0] - b[0])) {
    // The highest is this value if no roll is above it, except when they're all below it.
    // This equals (below + prob)^rolls - below^rolls, without losing precision by subtracting.
    let sum = 0
    for (let i = 0; i < rolls; i++) sum += (below + prob) ** i * below ** (rolls - 1 - i)
    result.set(value, prob * sum)
    below += prob
  }
  return result
}

// Distribution of the lowest of several identical rolls
export function worstOf(dist, rolls) {
  return negateDist(bestOf(negateDist(dist), rolls))
}

// Flip the sign of every value, for rolls that are subtracted
export function negateDist(dist) {
  return new Map([...dist].map(([value, prob]) => [-value, prob]))
}

// Multiply every probability by a factor
export function scaleDist(dist, factor) {
  return new Map([...dist].map(([value, prob]) => [value, prob * factor]))
}

// For taking half damage (rounded down) on a successful save
export function halveDist(dist) {
  const result = new Map()
  for (const [value, prob] of dist) {
    addProbability(result, Math.floor(value / 2), prob)
  }
  return result
}

// Combine the weighted distributions of mutually exclusive outcomes
export function superpositionDists(dist1, dist2) {
  const result = new Map(dist1)
  for (const [value, prob] of dist2) {
    addProbability(result, value, prob)
  }
  return result
}
