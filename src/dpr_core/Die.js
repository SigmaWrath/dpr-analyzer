import { addDists, bestOf, worstOf } from './probabilityUtils.js'

// A roll of one die, or of a set of dice that are added together.
//   mode:    '' (normal), 'A' (advantage), 'D' (disadvantage) or 'E' (elven accuracy).
//            For a set, the whole set is rolled again, and the best or worst total is kept.
//   floor:   lower rolls count as this number. 2d6 with a floor of 3 is Great Weapon Fighting.
//   reroll:  rolls of this number or lower are rolled again once, and the new roll is kept
//   setSize: the number of dice in the set
export class Die {
  constructor(sides, mode = '', { floor = 1, reroll = 0, setSize = 1 } = {}) {
    if (!Number.isInteger(sides) || sides < 1) {
      throw new Error(`A die needs at least 1 side, got "${sides}"`)
    }
    if (!['', 'A', 'D', 'E'].includes(mode)) {
      throw new Error(`Unexpected die mode "${mode}"`)
    }
    this.sides = sides
    this.mode = mode
    this.floor = floor
    this.reroll = reroll
    this.setSize = setSize
  }

  // The same die with extra sources of advantage (1) or disadvantage (-1). Having both always cancels out.
  withAdvantage(sources) {
    const hasAdvantage = this.mode === 'A' || this.mode === 'E' || sources.includes(1)
    const hasDisadvantage = this.mode === 'D' || sources.includes(-1)
    const mode = hasAdvantage && hasDisadvantage ? '' : hasDisadvantage ? 'D' : this.mode === 'E' ? 'E' : hasAdvantage ? 'A' : ''
    return new Die(this.sides, mode, this)
  }

  // Average roll
  avg() {
    if (this.floor > 1 || this.reroll > 0 || this.setSize > 1) {
      let avg = 0
      for (const [roll, prob] of this.distribution()) avg += roll * prob
      return avg
    }
    const n = this.sides
    const disadvantageAvg = (2 * n + 1) * (n + 1) / (6 * n)
    switch (this.mode) {
      case 'D': return disadvantageAvg
      case 'A': return (n + 1) - disadvantageAvg
      case 'E': return (n + 1) - (n + 1) ** 2 / (4 * n)
      default: return n / 2 + 0.5
    }
  }

  // Probability distribution of a roll, as a Map of {roll: probability}.
  // For a single die, keepFace can leave out some of the faces that it can land on,
  // so the probabilities add up to less than 1.
  distribution(keepFace = () => true) {
    if (this.setSize === 1) {
      return this.applyFloor(new Map([...this.faces()].filter(([face]) => keepFace(face))))
    }

    const oneDie = new Die(this.sides, '', { floor: this.floor, reroll: this.reroll }).distribution()
    let total = oneDie
    for (let i = 1; i < this.setSize; i++) total = addDists(total, oneDie)
    return this.applyMode(total)
  }

  // Chances of a single die landing on each face, after any rerolls
  faces() {
    const n = this.sides
    if (n === 20 && this.mode && this.reroll > 0) return this.rerollOneD20()

    const faces = new Map()
    for (let face = 1; face <= n; face++) {
      const chanceToKeep = face > this.reroll ? 1 / n : 0
      faces.set(face, chanceToKeep + (this.reroll / n) * (1 / n))
    }
    return this.applyMode(faces)
  }

  // Where a d20 can end up after rerolling one of its dice, given the face that was kept from the first roll
  facesAfterReroll(keptFace) {
    const oneDie = new Die(this.sides, '', { reroll: this.reroll }).faces()
    const result = new Map()
    const add = (face, prob) => result.set(face, (result.get(face) ?? 0) + prob)
    if (this.mode === 'D') {
      // The lowest die is rerolled, but the other one still counts. It was at least as high as the kept face.
      const others = [...oneDie].filter(([face]) => face >= keptFace).map(([face, prob]) => [face, face === keptFace ? prob : 2 * prob])
      const total = others.reduce((sum, [, prob]) => sum + prob, 0)
      for (const [other, otherProb] of others) {
        for (const [face, prob] of oneDie) add(Math.min(other, face), prob * otherProb / total)
      }
    } else {
      // With advantage, the kept face still counts, since it's better to reroll a lower die
      for (const [face, prob] of oneDie) add(this.mode ? Math.max(keptFace, face) : face, prob)
    }
    return result
  }

  // With advantage or disadvantage on a d20, the rules only let you reroll one of the dice.
  // It's the lowest one, because that always helps the most.
  rerollOneD20() {
    const faces = new Map(Array.from({ length: 20 }, (_, i) => [i + 1, 0]))
    const pick = this.mode === 'D' ? Math.min : Math.max
    const dice = this.mode === 'E' ? 3 : 2
    const chance = 1 / 20 ** dice
    for (let i = 0; i < 20 ** dice; i++) {
      const rolls = Array.from({ length: dice }, (_, j) => Math.floor(i / 20 ** j) % 20 + 1).sort((a, b) => a - b)
      if (rolls[0] > this.reroll) {
        faces.set(pick(...rolls), faces.get(pick(...rolls)) + chance)
        continue
      }
      const [, ...others] = rolls
      for (let face = 1; face <= 20; face++) {
        const result = pick(...others, face)
        faces.set(result, faces.get(result) + chance / 20)
      }
    }
    return faces
  }

  applyMode(dist) {
    switch (this.mode) {
      case 'A': return bestOf(dist, 2)
      case 'D': return worstOf(dist, 2)
      case 'E': return bestOf(dist, 3)
      default: return dist
    }
  }

  applyFloor(dist) {
    const result = new Map()
    for (const [roll, prob] of dist) {
      const value = Math.max(roll, this.floor)
      result.set(value, (result.get(value) ?? 0) + prob)
    }
    return result
  }
}
