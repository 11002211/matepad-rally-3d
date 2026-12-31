import { Box3, Group, Vector3 } from 'three'
import type { Settings } from '../config/settings'
import type { Track } from '../terrain/trackBuilder'
import { corners } from '../vehicles/vehicleCatalog'
import { Damage } from './deformation'
import { Dynamics, type Controls } from './dynamics'
import { Wheel } from './suspension'
import { profiles } from './vehicleSpecs'

export type { Controls } from './dynamics'
const clamp = (x:number,limit:number) => Math.max(-limit,Math.min(limit,x))

class Corner extends Wheel {
  readonly rotor: Group
  constructor(readonly hub: Group) {
    super(hub.position.clone(),hub.userData.radius)
    this.rotor=hub.getObjectByName('spin') as Group
  }
}

// Three.js adapter. Geometry ownership, camera coordinates and wheel order
// are unchanged. The headless tests use the same Dynamics.integrate method.
export class CarPhysics extends Dynamics<Corner> {
  readonly damage:Damage
  impactX=0; impactZ=0
  impact=0
  private separation=1
  private peak=0

  constructor(readonly model:Group, readonly track:Track, readonly settings:Settings) {
    const size=new Box3().setFromObject(model,true).getSize(new Vector3())
    const profile=profiles[model.userData.entryId as keyof typeof profiles] ?? profiles[model.name as keyof typeof profiles] ?? profiles.compact
    const wheels=corners.map(key=>new Corner(model.getObjectByName(key) as Group))
    super(profile,wheels,size.x*.47,size.z*.5,track,settings.controls)
    this.damage=new Damage(model.getObjectByName('chassis') as Group,settings.physics.damage)
    this.reset()
  }

  reset(row=0, lane=0, repair=true) {
    const r=this.track.route.rows[row]!
    this.resetMotion(r.x+r.tz*lane,r.z-r.tx*lane,Math.atan2(r.tx,r.tz))
    if (repair) this.damage.reset()
    this.impact=this.peak=0
    this.separation=1
    this.pose()
  }

  step(dt:number,input:Controls) {
    this.impact=0
    this.separation+=dt
    if (this.integrate(dt,input,this.damage.power,this.damage.pull)) this.railDamage()
  }

  private railDamage() {
    if (this.separation>.45) this.peak=0
    this.separation=0
    if (this.hit.closing>=.7 && this.hit.energy>this.peak) {
      if (this.hit.closing>this.impact) {
        this.impactX=this.hit.x
        this.impactZ=this.hit.z
        this.impact=this.hit.closing
      }
      this.damage.hit(this,this.hit,1,1,this.peak)
      this.peak=this.hit.energy
    }
  }

  // A pair correction near a wall can move a car outside the signed corridor.
  // Recheck after recording both dents: the impact manifold is reused.
  private constrain(oldX:number, oldZ:number) {
    if (this.center.barrier<this.halfLength+.5 &&
        this.hit.barrier(this,this.track,oldX,oldZ,this.yaw)) this.railDamage()
    this.track.sample(this.x,this.z,this.center)
    this.speed=Math.sqrt(this.vx*this.vx+this.vz*this.vz)
  }

  collide(other: CarPhysics, damage=true) {
    const ax=this.x, az=this.z, bx=other.x, bz=other.z
    if (this.hit.pair(this,other)) {
      if (this.hit.closing > this.impact) {
        this.impact = this.hit.closing
        this.impactX = this.hit.x
        this.impactZ = this.hit.z
      }
      if (this.hit.closing > other.impact) {
        other.impact = this.hit.closing
        other.impactX = this.hit.x
        other.impactZ = this.hit.z
      }
      const hard=this.hit.closing>=.7
      if (damage && hard) {
        this.damage.hit(this,this.hit,1,.5)
        other.damage.hit(other,this.hit,-1,.5)
      }
      this.constrain(ax,az)
      other.constrain(bx,bz)
      return hard
    }
    return false
  }

  pose() {
    this.model.position.set(this.x,this.y,this.z)
    this.model.rotation.set(-this.pitch,this.yaw,this.roll,'YXZ')
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]!
      const travel = w.q.y-w.sink-this.y-w.rest.z*this.pitch-w.rest.x*this.roll
      w.hub.position.y = w.rest.y+clamp(travel,.16)
      w.hub.rotation.y = w.steer
      w.rotor.rotation.x = w.tire.angle
    }
  }
}
