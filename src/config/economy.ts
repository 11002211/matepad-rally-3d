import { models } from './assets'

// Body names match the source GLB before GLTFLoader sanitizes node names.
function packCar(body: string, price: number) {
  return { model: models.pack, body, price }
}

export const vehicles = {
  compact: packCar('Compact Body', 0),
  hatchback: packCar('Hatchback Body', 1200),
  sedan: packCar('Sedan Body', 2000),
  wagon: packCar('Wagon Body', 2900),
  minivan: packCar('minivan body', 3800),
  coupe: packCar('Coupe Body', 5000),
  pickup: packCar('Pickup Body', 6400),
  suv: packCar('SUV Body', 8100),
  offroad: packCar('Offroad Body', 10000),
  sport: packCar('Sport body', 12500),
  asti: { model: models.asti, body: null, price: 18000 },
} as const
export type VehicleId = keyof typeof vehicles

export const podiumCredits = { 1: 1000, 2: 650, 3: 400 } as const
export const roamBonuses = {
  explorationPerKm: 50,
  cleanSector: 100,
  style: { driftPerSecond: 5, jumpLanding: 30, maxPerCombo: 150 },
} as const

// Relative tuning indices: power, cornering stiffness, loose-ground drive, steering response.
export const ratings: Record<VehicleId,readonly [number,number,number,number]> = {
  compact:[61,72,65,84], hatchback:[65,75,67,89], sedan:[73,79,58,76],
  wagon:[71,77,74,73], minivan:[68,76,81,66], coupe:[85,88,53,90],
  pickup:[83,68,95,67], suv:[84,78,91,74], offroad:[88,80,100,78],
  sport:[97,96,56,94], asti:[95,94,94,98],
}
