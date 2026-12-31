// Class estimates in kg, kg m², m and m². Bias is front axle torque share.
// The four garage indices are power, lateral stiffness, loose-ground ability
// and steering response. These are the same indices shown in the UI.
function vehicle(mass:number, inertia:number, cg:number, bias:number,
  cd:number, area:number, clFront:number, clRear:number,
  ratings:readonly [number,number,number,number], turbo=false) {
  const layout = bias===1 ? 'FWD' : bias===0 ? 'RWD' : 'AWD'
  return {mass,inertia,cg,bias,layout,cd,area,clFront,clRear,ratings,turbo}
}

export const profiles = {
  veloce:    vehicle(1260,1660,.414,0,   .291,1.94,.161,.263,[100,96,48,96],true),
  arrow:     vehicle(1125,1490,.452,.49, .328,2.08,.118,.172,[91,93,96,99],true),
  nord:      vehicle(1460,2110,.478,.41, .304,2.16,.143,.184,[96,95,86,90],true),
  compact:   vehicle(1080,1470,.49,1,   .32,2.02,.045,.055,[61,72,65,84]),
  hatchback: vehicle(1160,1610,.50,1,   .31,2.08,.050,.065,[65,75,67,89]),
  sedan:     vehicle(1320,2050,.51,1,   .30,2.16,.055,.065,[73,79,58,76]),
  wagon:     vehicle(1420,2320,.54,.55, .33,2.24,.055,.075,[71,77,74,73]),
  minivan:   vehicle(1750,2900,.64,1,   .36,2.65,.040,.050,[68,76,81,66]),
  coupe:     vehicle(1380,2010,.46,0,   .31,2.04,.085,.115,[85,88,53,90]),
  pickup:    vehicle(2100,3850,.72,.45, .42,2.86,.045,.060,[83,68,95,67]),
  suv:       vehicle(1950,3380,.68,.50, .38,2.72,.050,.065,[84,78,91,74]),
  offroad:   vehicle(2150,3740,.76,.50, .44,2.91,.050,.065,[88,80,100,78]),
  sport:     vehicle(1340,1830,.43,0,   .30,1.99,.140,.210,[97,96,56,94],true),
  asti:      vehicle(1180,1580,.46,.43, .35,2.03,.160,.220,[95,94,94,98],true),
}
export type VehicleSpec = typeof profiles.compact
