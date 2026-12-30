export interface Surface {
  friction: number
  rollingResistance: number
  suspensionDamping: number
  slipThreshold: number
  sinkageDepth: number
  aquaplaneFactor: number
}

function surface(friction: number, rollingResistance: number, suspensionDamping: number,
  slipThreshold: number, sinkageDepth = 0, aquaplaneFactor = 0): Surface {
  return { friction, rollingResistance, suspensionDamping, slipThreshold, sinkageDepth, aquaplaneFactor }
}

// Dampers in N·s/m, unloaded-to-full rut depth in meters.
export const surfaces = {
  asphalt:  surface(1.13, 0.014, 3200, 0.18),
  concrete: surface(1.02, 0.017, 3100, 0.17),
  grass:    surface(0.64, 0.047, 3600, 0.15),
  gravel:   surface(0.83, 0.032, 3550, 0.12),
  mud:      surface(0.56, 0.059, 4100, 0.09, 0.115),
  sand:     surface(0.59, 0.066, 4050, 0.10, 0.085),
  rock:     surface(0.79, 0.044, 3400, 0.19),
  snow:     surface(0.48, 0.045, 3800, 0.10, 0.095),
  ice:      surface(0.26, 0.019, 3100, 0.07),
  puddle:   surface(0.68, 0.035, 3300, 0.12, 0, 0.77),
} as const
export type SurfaceId = keyof typeof surfaces
