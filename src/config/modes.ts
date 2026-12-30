import { skies } from './assets'

export const modes = { race: 'Race', freeRoam: 'Free Roam' } as const
export type Mode = keyof typeof modes
export const defaultRace = { laps: 3, totalVehicles: 6 } as const

type Surface = 'Gravel' | 'Asphalt' | 'Grass' | 'Concrete' | 'Mud' | 'Snow' | 'Ice'
export type Weather = 'clear' | 'sunset' | 'rain' | 'snow'

interface Track {
  label: string
  price: number
  lengthKm: number
  elevation: string
  weather: Weather
  hdri: typeof skies[keyof typeof skies]
  // Percentage keys double as ordered surface badges.
  mix: Partial<Record<Surface, number>>
  accent: `#${string}`
  route: string // preview path in a 100 x 62 viewBox
}

export const tracks = {
  mixedRally: {
    label: 'Mixed Rally', price: 0, lengthKm: 6.4, elevation: 'Rolling hills',
    weather: 'clear', hdri: skies.meadow, accent: '#ff5626',
    mix: { Gravel: 44, Asphalt: 22, Snow: 12, Mud: 10, Grass: 6, Concrete: 6 },
    route: 'M12 38 Q4 32 18 24 L35 14 Q41 11 47 16 L56 23 Q59 25 64 21 L80 8 Q87 3 91 12 L95 29 Q96 37 83 37 L65 38 Q58 38 53 45 L48 53 Q44 59 36 54 Z',
  },
  sunsetAsphaltMeadow: {
    label: 'Sunset Asphalt Meadow', price: 2500, lengthKm: 8.2, elevation: 'Gentle slopes',
    weather: 'sunset', hdri: skies.sunset, accent: '#ffb152',
    mix: { Asphalt: 90, Gravel: 10 },
    route: 'M11 42 Q2 35 15 27 L48 7 Q58 2 63 11 L69 21 Q72 26 82 24 Q98 21 95 34 Q92 43 78 46 L49 55 Q40 58 37 48 Q35 39 26 43 Q16 47 11 42 Z',
  },
  rainyMudForest: {
    label: 'Rainy Mud Forest', price: 5500, lengthKm: 5.7, elevation: 'Steep climbs',
    weather: 'rain', hdri: skies.overcast, accent: '#61d6b5',
    mix: { Mud: 60, Gravel: 40 },
    route: 'M9 34 Q3 29 13 19 L29 6 Q36 2 45 9 L54 16 Q56 19 68 13 Q74 9 81 16 L93 32 Q100 43 86 44 L73 43 Q63 42 64 51 Q65 61 50 55 L35 46 Q31 43 21 43 Z',
  },
  snowyMountain: {
    label: 'Snowy Mountain', price: 9000, lengthKm: 9.1, elevation: 'Alpine passes',
    weather: 'snow', hdri: skies.clear, accent: '#78bcff',
    mix: { Snow: 70, Ice: 30 },
    route: 'M9 38 Q4 32 16 25 L52 6 Q64 2 61 14 L58 23 Q57 29 69 24 L83 18 Q96 13 93 29 L87 47 Q85 54 75 51 L54 42 Q49 39 41 49 L36 55 Q30 59 23 52 Z',
  },
} as const satisfies Record<string, Track>

export type TrackId = keyof typeof tracks
export const trackIds = Object.keys(tracks) as TrackId[]

export function randomTrack(pool: readonly TrackId[] = trackIds): TrackId | undefined {
  return pool[Math.floor(Math.random() * pool.length)]
}
