import { profiles } from '../physics/vehicleSpecs'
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

// Keep the garage and the numerical solver on one set of tuning indices.
export const ratings = Object.fromEntries(
  (Object.keys(vehicles) as VehicleId[]).map(id => [id,profiles[id].ratings])
) as Record<VehicleId,readonly [number,number,number,number]>
