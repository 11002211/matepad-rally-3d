import type { Group, Scene } from 'three'
import { entries, type GarageId } from '../config/economy'
import { defaultRace } from '../config/modes'
import { CarPhysics } from '../physics/carPhysics'
import { contactShadow } from '../graphics/lightingAndAtmosphere'
import { TireTracks } from '../terrain/tireTracks'
import { vehicleLights } from '../vehicles/vehicleLights'
import { NpcDriver, racingLine } from './npcDriver'

export function raceGrid(player:CarPhysics, world:Scene, catalog:(id:GarageId,mutable:boolean)=>Group) {
  const pool=(Object.keys(entries) as GarageId[]).filter(id=>id!==player.model.userData.entryId)
  // Seed the front row with genuine contenders. Pick before the start,
  // never adjust performance to match the player's position or lap time.
  const seeds:GarageId[]=player.track.route.id==='sunsetAsphaltMeadow'
    ? ['veloce','sport','comet','asti','nord'] : ['asti','arrow','nord','wagon']
  for (let i=seeds.length-1;i>=0;i--) if (!pool.includes(seeds[i]!)) seeds.splice(i,1)
  const cars=[player], line=racingLine(player.track)
  const settings={...player.settings,controls:{...player.settings.controls,sensitivity:1}}
  const trails=new TireTracks()
  world.add(trails.group)
  const rivals=Array.from({length:defaultRace.totalVehicles-1},(_,slot)=>{
    const pick=slot<3 ? seeds.splice(Math.floor(Math.random()*seeds.length),1)[0]! :
      pool[Math.floor(Math.random()*pool.length)]!
    const id=pool.splice(pool.indexOf(pick),1)[0]!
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
