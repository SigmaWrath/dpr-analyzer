// The 3D graph blends from a secondary color (low) to the main graph color (high).
// These two go well together, so other colors get a partner with the same relationship.
export const DEFAULT_GRAPH_COLOR = '#21b1ceff'
const DEFAULT_PARTNER = '#bcf4ff'

// Partners have to be at least this much lighter than the main color to stand out from it
const MIN_LIGHTNESS_STEP = 0.1
// Partners of very dark colors are at least this light, so that the graph shows up on its dark background
const MIN_PARTNER_LIGHTNESS = 0.55

// Conversions to and from OKLCH, where equal lightness looks equally bright for every hue:
// https://bottosson.github.io/posts/oklab/
function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const labA = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
  const labB = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  return {
    lightness: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    chroma: Math.hypot(labA, labB),
    hue: Math.atan2(labB, labA),
  }
}

// Returns [r, g, b], which are outside of 0 to 1 if a screen can't display the color
function oklchToLinearRgb({ lightness, chroma, hue }) {
  const labA = chroma * Math.cos(hue)
  const labB = chroma * Math.sin(hue)
  const l = (lightness + 0.3963377774 * labA + 0.2158037573 * labB) ** 3
  const m = (lightness - 0.1055613458 * labA - 0.0638541728 * labB) ** 3
  const s = (lightness - 0.0894841775 * labA - 1.2914855480 * labB) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ]
}

function isDisplayable(color) {
  return oklchToLinearRgb(color).every(c => c >= -0.001 && c <= 1.001)
}

function oklchToHex(color) {
  // Make the color less vivid until a screen can display it
  let { chroma } = color
  while (chroma > 0 && !isDisplayable({ ...color, chroma })) {
    chroma = Math.max(chroma - 0.002, 0)
  }

  return '#' + oklchToLinearRgb({ ...color, chroma }).map(c => {
    const clamped = Math.min(Math.max(c, 0), 1)
    const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055
    return Math.round(srgb * 255).toString(16).padStart(2, '0')
  }).join('')
}

const defaultMain = hexToOklch(DEFAULT_GRAPH_COLOR)
const defaultPartner = hexToOklch(DEFAULT_PARTNER)
const LIGHTNESS_STEP = defaultPartner.lightness - defaultMain.lightness
const CHROMA_RATIO = defaultPartner.chroma / defaultMain.chroma
const HUE_SHIFT = defaultPartner.hue - defaultMain.hue

// The color that goes with a main graph color (a hex string) in the 3D graph
export function partnerColor(graphColor) {
  const main = hexToOklch(graphColor)

  // Go lighter by the same step as the default colors. If the partner would lose its color
  // and turn whitish at that lightness, use a smaller step instead.
  const partner = {
    lightness: Math.min(
      Math.max(main.lightness + LIGHTNESS_STEP, MIN_PARTNER_LIGHTNESS),
      defaultPartner.lightness
    ),
    chroma: main.chroma * CHROMA_RATIO,
    hue: main.hue + HUE_SHIFT,
  }
  while (partner.lightness > main.lightness && !isDisplayable(partner)) {
    partner.lightness -= 0.005
  }
  if (partner.lightness - main.lightness >= MIN_LIGHTNESS_STEP) {
    return oklchToHex(partner)
  }

  // The main color is already very light, so go darker instead
  return oklchToHex({ ...main, lightness: main.lightness - LIGHTNESS_STEP })
}
