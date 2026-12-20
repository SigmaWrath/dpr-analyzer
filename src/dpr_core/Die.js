// A single die. mode is '' (normal), 'A' (advantage), 'D' (disadvantage) or 'E' (elven accuracy)
export class Die {
  constructor(sides, mode = '') {
    if (!Number.isInteger(sides) || sides < 1) {
      throw new Error(`A die needs at least 1 side, got "${sides}"`)
    }
    this.sides = sides
    this.mode = mode
  }

  // Average roll of the die
  avg() {
    const n = this.sides
    const disadvantageAvg = (2 * n + 1) * (n + 1) / (6 * n)
    switch (this.mode) {
      case '': return n / 2 + 0.5
      case 'D': return disadvantageAvg
      case 'A': return (n + 1) - disadvantageAvg
      case 'E': return (n + 1) - (n + 1) ** 2 / (4 * n)
      default: throw new Error(`Unexpected die mode "${this.mode}"`)
    }
  }

  // Probability distribution of a roll, as a Map of {roll: probability}
  distribution() {
    const n = this.sides
    const dist = new Map()
    for (let i = 0; i < n; i++) {
      switch (this.mode) {
        case '': dist.set(i + 1, 1 / n); break
        case 'A': dist.set(i + 1, (2 * i + 1) / n ** 2); break
        case 'D': dist.set(i + 1, (2 * n - 2 * i - 1) / n ** 2); break
        case 'E': dist.set(i + 1, (1 + 3 * i + 3 * i ** 2) / n ** 3); break
        default: throw new Error(`Unexpected die mode "${this.mode}"`)
      }
    }
    return dist
  }
}
