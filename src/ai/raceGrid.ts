import type { Group, Scene } from 'three'
import { vehicles, type VehicleId } from '../config/economy'
import { defaultRace } from '../config/modes'
import { CarPhysics } from '../physics/carPhysics'
import { contactShadow } from '../graphics/lightingAndAtmosphere'
import { TireTracks } from '../terrain/tireTracks'
import { vehicleLights } from '../vehicles/vehicleLights'
import { NpcDriver, racingLine } from './npcDriver'

export function raceGrid(player:CarPhysics, world:Scene, catalog:(id:VehicleId,mutable:boolean)=>Group) {
  const pool=(Object.keys(vehicles) as VehicleId[]).filter(id=>id!==player.model.name)
  const cars=[player], line=racingLine(player.track)
  const settings={...player.settings,controls:{...player.settings.controls,sensitivity:1}}
  const trails=new TireTracks()
  world.add(trails.group)
  const rivals=Array.from({length:defaultRace.totalVehicles-1},(_,slot)=>{
    const id=pool.splice(Math.floor(Math.random()*pool.length),1)[0]!
    const car=new CarPhysics(catalog(id,true),player.track,settings)
    cars.push(car)
    car.reset(line.n-2-slot,slot%2 ? -2.25 : 2.25)
    const driver=new NpcDriver(car,line,slot)
    const lights=vehicleLights(world,car), shadow=contactShadow(car)
    const marks=new TireTracks(trails)
    world.add(car.model,shadow.mesh)
    return {car,driver,lights,shadow,marks}
  })
  player.reset(line.n-7,-2.25)
  // Sustained door-to-door contact is a single damage event, even across solver ticks.
  const cooldown = new Float32Array(cars.length*cars.length)
  function step(dt:number) {
    for (let i=0;i<rivals.length;i++) {
      const r=rivals[i]!
      if (!r.car.model.visible) continue
      r.driver.drive(dt,cars)
      r.car.step(dt,r.driver.input)
      r.marks.update(r.car)
    }
    for (let i=0;i<cars.length;i++) {
      const a=cars[i]!
      if (!a.model.visible) continue
      for (let j=i+1;j<cars.length;j++) {
        const b=cars[j]!
        const key=i*cars.length+j
        cooldown[key]!-=dt
        if (!b.model.visible || Math.abs(a.x-b.x)>6 || Math.abs(a.z-b.z)>6) continue
        if (a.collide(b,cooldown[key]!<=0)) cooldown[key]=.32
      }
    }
  }
  function pose() {
    for (let i=0;i<rivals.length;i++) {
      const r=rivals[i]!
      r.shadow.mesh.visible=r.car.model.visible
      r.car.pose()
      r.shadow.update()
      r.lights.update(r.driver.input)
    }
  }
  function dispose() {
    for (const r of rivals) {
      r.shadow.map.dispose()
      r.lights.dispose()
    }
  }
  return {cars,step,pose,dispose}
}
