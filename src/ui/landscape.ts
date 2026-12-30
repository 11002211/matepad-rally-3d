import type { TrackId } from '../config/modes'

// Original, fixed-seed stage illustrations. Only generated when the menu mounts.
const palettes = {
  mixedRally: ['#4b8599', '#ffe3a6', '#88918a', '#516868', '#213e36', '#132a29', '#afa344', '#df9861'],
  sunsetAsphaltMeadow: ['#974362', '#ffb04c', '#ce6653', '#903f48', '#5f3340', '#301f34', '#d66128', '#493e4b'],
  rainyMudForest: ['#27465b', '#a1c6c5', '#5e8389', '#3a6168', '#20474b', '#0b2a2c', '#456055', '#836658'],
  snowyMountain: ['#386b99', '#dbf3ff', '#7899b9', '#496784', '#294464', '#172e48', '#e4f3ff', '#a2bfd7'],
} as const

export function landscape(id: TrackId) {
  const [sky, haze, far, mid, pine, dark, verge, road] = palettes[id]
  const snow = id === 'snowyMountain'
  const sunset = id === 'sunsetAsphaltMeadow'
  const rain = id === 'rainyMudForest'
  let seed = 239
  function rand() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }

  let shapes = ''
  function path(d: string, color: string, opacity = 1) {
    shapes += `<path d="${d}" fill="${color}" opacity="${opacity}"/>`
  }

  if (!rain) {
    const x = sunset ? 250 : 315
    shapes += `<circle cx="${x}" cy="82" r="80" fill="url(#glow-${id})"/>
      <circle cx="${x}" cy="82" r="${sunset ? 25 : 14}" fill="#fff5c6"/>`
  }
  for (let i = 0; i < 21; i++) {
    const x = Math.round(rand() * 460 - 50)
    const y = Math.round(rand() * 76 + 20)
    path(`M${x} ${y}l22 -3 20 1 26 -3 43 5 -63 2z`, haze, rand() * 0.4)
  }

  // Layer ridges behind the valley, then cut sunlit faces into the peaks.
  for (let i = 0; i < 2; i++) {
    const base = 130 + i * 12
    const peaks = snow ? [35, 97, 174, 256, 390] : [13, 104, 158, 292, 385]
    for (const x0 of peaks) {
      const x = Math.round(x0 + rand() * 40)
      const y = Math.round((snow ? 16 : sunset ? 80 : 48) + i * 34 + rand() * 39)
      const h = base - y
      path(`M${x - 145} ${base}l65 -${h * 0.45} 12 3 L${x - 20} ${y + 9} l7 3 L${x} ${y}l25 19 7 -2 34 ${h * 0.4} 18 4 L${x + 142} ${base}z`, i ? mid : far)
      path(`M${x} ${y}l-13 12 -7 -3 -48 ${h * 0.55 - 12} 21 -6 16 -14 -4 13 19 -14 -9 23 32 -26 -13 4 9 -17z`, snow ? '#f9fdff' : haze, snow ? 0.93 : 0.29)
    }
  }

  for (let layer = 0; layer < 3; layer++) {
    const color = [mid, pine, dark][layer]!
    const base = 121 + layer * 19
    path(`M0 ${base - 49} Q210 ${base + 41} 420 ${base - 58}V250H0Z`, color)
    for (let x = -6; x < 420; x += 3 + layer * 2) {
      const edge = Math.abs(x - 217) / 217
      if (edge < layer * 0.34 || (sunset && rand() < 0.86)) continue
      const y = Math.round(base - 40 * edge * edge)
      const h = Math.round(7 + edge * (rand() + 0.25) * (rain ? 55 : 30) * (layer + 0.55))
      const w = Math.round(h * 0.19)
      shapes += `<use href="#tree-${id}" fill="${color}" transform="translate(${x} ${y}) scale(${w} ${h})"/>`
    }
  }
  path('M0 127Q95 118 207 132Q311 140 420 105V250H0Z', verge)
  for (let i = 0; i < 95; i++) {
    const x = Math.round(rand() * 420)
    const y = Math.round(136 + rand() * 69)
    path(`M${x} ${y}l19 -3 13 1 -20 3z`, i % 2 ? haze : dark, 0.35)
  }

  const bend = sunset || rain ? 'translate(420) scale(-1 1)' : ''
  shapes += `<g transform="${bend}">`
  path('M192 130C290 130 339 144 254 154S132 190 181 250H0C-12 190 115 163 212 151S280 135 192 130', road)
  path('M192 130Q375 138 240 153T77 250H97Q105 168 248 154T192 130', haze, rain ? 0.68 : 0.35)
  path('M189 130Q348 137 211 151T-8 240H4Q26 177 215 152T189 130', snow ? '#fff' : '#ffe5bb', 0.68)
  for (const [x, y, h] of [[310,151,13], [243,169,23], [76,164,19], [157,146,9]] as const) {
    path(`M${x} ${y}v-${h}h4v${h}z`, '#fff')
    path(`M${x} ${y - h + 2}h4v4h-4z`, '#f43f19')
  }
  shapes += '</g>'
  if (rain || snow) {
    for (let i = 0; i < 115; i++) {
      path(`M${Math.round(rand()*420)} ${Math.round(rand()*200)}${rain ? 'l-5 14 6 -14z' : 'h2v2h-2z'}`, '#fff', rand() * 0.6)
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" class="landscape" viewBox="0 0 420 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky-${id}" x2="0" y2="0.52"><stop stop-color="${sky}"/><stop offset="1" stop-color="${haze}"/></linearGradient>
      <radialGradient id="glow-${id}"><stop stop-color="#fff6b8"/><stop offset="1" stop-color="#ffd878" stop-opacity="0"/></radialGradient>
      <path id="tree-${id}" d="M0 -1L.53 -.5 .29 -.56 .82 -.24 .48 -.3 1 0H-1L-.48 -.3 -.82 -.24 -.29 -.56 -.53 -.5Z"/>
    </defs>
    <rect width="420" height="250" fill="url(#sky-${id})"/>${shapes}</svg>`
}
