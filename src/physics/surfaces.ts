// B: stiffness, C: shape, D: peak mu, E: curvature. Slip is a dimensionless
// speed ratio longitudinally and radians laterally. Both axes use the same
// normalized curve, with a lateral stiffness scale and a separate peak ratio.
export function pacejka(s: number, B: number, C: number, D: number, E: number) {
  const x = B*s
  return D*Math.sin(C*Math.atan(x-E*(x-Math.atan(x))))
}

const resolution = 512
function surface(B:number, C:number, D:number, E:number, lateral:number, relaxation:number,
  rollingResistance:number, suspensionDamping:number, slipThreshold:number,
  sinkageDepth=0, aquaplaneFactor=0) {
  // Avoid repeated transcendental calls inside the implicit wheel solve.
  // The input range covers opposing wheel/ground velocities (|slip| <= 2).
  const curve = new Float32Array(3*resolution+1)
  for (let i=0;i<curve.length;i++) curve[i]=pacejka(i/resolution,B,C,1,E)
  return { B,C,D,E,friction:D,curve,lateral,relaxation,rollingResistance,
    suspensionDamping,slipThreshold,sinkageDepth,aquaplaneFactor }
}

export const surfaces = {
  //         B     C     D     E    Dy/Dx  L [m]   Crr   bump   slip  rut [m]
  asphalt:  surface(12, 1.68, 1.48, .74, .99, .26, .014, 3200, .18),
  concrete: surface(11, 1.66, 1.39, .70, .98, .28, .017, 3100, .17),
  grass:    surface(6.2,1.42, .64, .40, .90, .44, .047, 3600, .15),
  gravel:   surface(7.2,1.48, .94, .42, .94, .38, .032, 3550, .12),
  mud:      surface(5.6,1.40, .69, .36, .87, .50, .082, 4100, .09, .115),
  sand:     surface(5.9,1.43, .72, .40, .90, .46, .066, 4050, .10, .085),
  rock:     surface(8.2,1.55, .79, .54, .94, .32, .044, 3400, .19),
  snow:     surface(5.2,1.38, .65, .32, .92, .51, .045, 3800, .10, .095),
  ice:      surface(4.8,1.35, .26, .28, .90, .54, .019, 3100, .07),
  puddle:   surface(7.6,1.52, .68, .56, .92, .36, .035, 3300, .12, 0, .77),
}
export type SurfaceId = keyof typeof surfaces
export type Surface = typeof surfaces.asphalt

export function normalized(s:number, mat:Surface) {
  const x = Math.min(3*resolution-1,Math.abs(s)*resolution)
  const i = Math.floor(x), values = mat.curve
  const value = values[i]!+(values[i+1]!-values[i]!)*(x-i)
  return s<0 ? -value : value
}

// Lift carries part of the vertical reaction without producing shear force.
export function peakMu(mat: Surface, load:number, speed2:number, water:number) {
  const sensitivity = Math.max(.83,Math.min(1.08,1-.075*(load/3200-1)))
  const lift = Math.min(.86,mat.aquaplaneFactor*water*speed2/900)
  return mat.D*sensitivity*(1-lift)
}
