import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GRAPH_COLOR, partnerColor } from '../src/colors.js'

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

test('the default color keeps its original partner', () => {
  assert.equal(DEFAULT_GRAPH_COLOR, '#21b1ceff')
  assert.equal(partnerColor(DEFAULT_GRAPH_COLOR), '#bcf4ff')
  assert.equal(partnerColor('#21b1ce'), '#bcf4ff')
})

test('vibrant colors get a lighter partner that still has color', () => {
  for (const color of ['#e03c3c', '#ff0000', '#f08c1e', '#3cb450', '#2850dc', '#8c3cdc', '#e650a0']) {
    const main = channels(color)
    const partner = channels(partnerColor(color))
    const sum = list => list.reduce((x, y) => x + y)
    assert.ok(sum(partner) > sum(main), color)
    assert.ok(Math.max(...partner) - Math.min(...partner) >= 50, `${color} and ${partner}`)
    assert.equal(partner.indexOf(Math.max(...partner)), main.indexOf(Math.max(...main)), color)
  }
})

test('grays stay gray', () => {
  for (const gray of ['#000000', '#808080', '#ffffff']) {
    const [r, g, b] = channels(partnerColor(gray))
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 1, gray)
  }
})

test('every color gets a valid partner that stands out from it', () => {
  for (let r = 0; r <= 255; r += 51) {
    for (let g = 0; g <= 255; g += 51) {
      for (let b = 0; b <= 255; b += 51) {
        const color = '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')
        const partner = partnerColor(color)
        assert.match(partner, /^#[0-9a-f]{6}$/)
        const partnerChannels = channels(partner)
        const distance = Math.hypot(...channels(color).map((c, i) => c - partnerChannels[i]))
        assert.ok(distance > 40, `${color} and ${partner}`)
      }
    }
  }
})
