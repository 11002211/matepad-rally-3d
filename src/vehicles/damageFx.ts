import type { CarPhysics } from '../physics/carPhysics'

type EmitSmoke = (x:number,y:number,z:number,color:number,size:number,lifetime:number,
  vx:number,vy:number,vz:number,smoke:boolean)=>void

// Carry fractional emissions across 120 Hz ticks. The shared spray pool owns the puffs.
export function damageFx(car: CarPhysics, emit: EmitSmoke) {
  let carry = 0
  function update(dt: number) {
    const damage = car.damage.front
    if (!car.model.visible || damage<=.5) {
      carry = 0
      return
    }
    const heavy = damage>.75
    carry += dt*(heavy ? 14 : 6)
    if (carry<1) return
    carry--
    const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw)
    const forward = car.halfLength*.69, lateral = car.radius*(Math.random()-.5)*.72
    const top = car.wheels[0]!.radius*2.6 + forward*car.pitch + lateral*car.roll
    emit(car.x+sin*forward+cos*lateral,car.y+top,car.z+cos*forward-sin*lateral,
      heavy ? 0x494a4c : 0xc4cacf,heavy ? .43 : .29,heavy ? 1.52 : 1.05,
      car.vx*.28+Math.random()*.55,1.05+Math.random()*.64,car.vz*.28+Math.random()*.4-.2,true)
  }
  return update
}

export function headlightPower(car: CarPhysics) {
  if (car.damage.front<=.65) return 1
  const t = car.track.puddles.time.value + car.model.id*.137
  const fault = Math.sin(t*12.7)+Math.sin(t*23.1)+Math.sin(t*6.3)
  return fault>1.86 ? .65 + .13*Math.sin(t*52) : 1
}
