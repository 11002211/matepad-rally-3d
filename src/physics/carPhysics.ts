import { Box3, Group, Vector3 } from 'three'
import type { Settings } from '../config/settings'
import type { Track } from '../terrain/trackBuilder'
import { Sample } from '../terrain/route'
import { corners } from '../vehicles/vehicleCatalog'
import { Impact } from './collision'
import { Damage } from './deformation'
import { surfaces } from './surfaces'
import { Tire } from './tireModel'

export interface Controls {
  left: boolean; right: boolean; gas: boolean; brake: boolean; handbrake: boolean
}

const ratios = [3.24,3.46,2.17,1.56,1.19,.97,.79]
const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit,x))
const gravity = 9.81

class Corner {
  readonly q = new Sample()
  readonly tire = new Tire()
  readonly rest: Vector3
  readonly rotor: Group
  readonly radius: number
  x = 0
  z = 0
  sink = 0
  load = 0
  steer = 0
  constructor(readonly hub: Group) {
    this.rest = hub.position.clone()
    this.radius = hub.userData.radius
    this.rotor = hub.getObjectByName('spin') as Group
  }
}

export class CarPhysics {
  readonly mass = 1320
  readonly radius: number
  readonly halfLength: number
  readonly inertia: number
  readonly wheels: Corner[]
  readonly damage: Damage
  readonly hit = new Impact()
  readonly center = new Sample()
  x = 0; y = 0; z = 0
  vx = 0; vy = 0; vz = 0
  yaw = 0; spin = 0
  pitch = 0; roll = 0
  pitchRate = 0; rollRate = 0
  steer = 0; speed = 0; rpm = 900; gear = 1
  private shiftTime = 0
  private reverseHold = 0

  constructor(readonly model: Group, readonly track: Track, settings: Settings) {
    const size = new Box3().setFromObject(model,true).getSize(new Vector3())
    this.radius = size.x*.47
    this.halfLength = size.z*.5
    this.inertia = this.mass*(size.x*size.x+size.z*size.z)/12
    this.wheels = corners.map(key => new Corner(model.getObjectByName(key) as Group))
    this.damage = new Damage(model.getObjectByName('chassis') as Group,settings.physics.damage)
    this.reset()
  }

  reset() {
    const r = this.track.route.rows[0]!
    this.x = r.x
    this.z = r.z
    this.y = r.y
    this.yaw = Math.atan2(r.tx,r.tz)
    this.track.sample(this.x,this.z,this.center)
    this.pitch = -this.center.nz*r.tz-this.center.nx*r.tx
    this.vx = this.vy = this.vz = this.speed = this.roll = this.spin = 0
    this.pitchRate = this.rollRate = this.steer = this.shiftTime = this.reverseHold = 0
    this.gear = 1
    this.rpm = 900
    this.damage.reset()
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]!
      w.sink = w.steer = w.tire.angle = w.tire.omega = w.load = 0
      w.q.y = this.y + w.rest.z*this.pitch
    }
    this.pose()
  }

  private drive(dt: number, input: Controls, forward: number, mean: number) {
    this.shiftTime = Math.max(0,this.shiftTime-dt)
    if (input.brake && !input.gas && Math.abs(forward) < .35) this.reverseHold += dt
    else this.reverseHold = 0
    if (this.reverseHold > .34) this.gear = 0
    if (input.gas && forward > -.35 && !this.gear) this.gear = 1
    const ratio = ratios[this.gear]!*3.88
    this.rpm = Math.max(950,Math.abs(mean)*ratio*9.5493)
    if (this.gear && this.shiftTime === 0) {
      if (this.rpm > 6650 && this.gear < 6) { this.gear++; this.shiftTime = .2 }
      else if (this.rpm < 2960 && this.gear > 1) { this.gear--; this.shiftTime = .16 }
    }
    const throttle = this.gear ? input.gas && !input.brake : input.brake && !input.gas
    const curve = (this.rpm-4300)/4300
    const torque = Math.max(0,350-135*curve*curve)
    if (!throttle || this.rpm > 7450 || this.shiftTime > .09) return 0
    return (this.gear ? 1 : -1)*ratio*torque*.89*this.damage.power
  }

  step(dt: number, input: Controls) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    const forward = this.vx*s+this.vz*c
    this.speed = Math.sqrt(this.vx*this.vx + this.vz*this.vz)
    const steerTarget = (+input.left - +input.right)*.58/(1+.0028*forward*forward)
    this.steer += clamp(steerTarget-this.steer,dt*1.9)
    let mean = 0
    for (let i = 0; i < 4; i++) mean += this.wheels[i]!.tire.omega*.25
    const torque = this.drive(dt,input,forward,mean)
    const braking = this.gear ? input.brake : input.gas
    const staticLoad = this.mass*gravity*.25
    let fx = 0, fz = 0, fy = -4*staticLoad-.56*this.speed*this.speed
    let yawTorque = 0, pitchTorque = 0, rollTorque = 0

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]!, q = w.q, tire = w.tire
      const x = w.rest.x, z = w.rest.z
      w.x = this.x + c*x+s*z
      w.z = this.z - s*x+c*z
      this.track.sample(w.x,w.z,q)
      const mat = surfaces[q.surface]
      const rut = mat.sinkageDepth * Math.min(1,w.load/staticLoad) *
        Math.min(1,.55 + Math.abs(tire.slipRatio)*.9 + .16/(1+this.speed))
      w.sink += (rut-w.sink)*Math.min(1,dt*13)
      const leftV = this.vx*c-this.vz*s+this.spin*z
      const frontV = forward-this.spin*x
      const groundV = -(q.nx*(leftV*c+frontV*s)+q.nz*(frontV*c-leftV*s))/q.ny
      const compression = q.y-w.sink-this.y-z*this.pitch-x*this.roll
      const rate = groundV-this.vy-z*this.pitchRate-x*this.rollRate
      const spring = staticLoad+compression*37000+rate*mat.suspensionDamping
      w.load = compression < -.18 ? 0 : Math.max(0,Math.min(5*staticLoad,spring))
      fy += w.load
      // Axle moment from unequal strut compression plus inertial transfer at CG height.
      pitchTorque += (w.load-staticLoad)*z
      rollTorque += (w.load-staticLoad)*x

      w.steer = i < 2 ? this.steer+this.damage.pull : 0
      const sn = Math.sin(w.steer), cs = Math.cos(w.steer)
      const u = frontV*cs+leftV*sn, v = leftV*cs-frontV*sn
      const brake = (braking ? (i < 2 ? 1820 : 1160) : 0)+(i >= 2 && input.handbrake ? 2200 : 0)
      // A viscous center/axle differential transfers torque away from spinning tires.
      const diff = clamp((mean-tire.omega)*7,160)
      tire.step(dt,u,v,w.radius,w.load,mat,q.water,torque*.25+diff,brake)
      const drag = (mat.rollingResistance+w.sink*.86)*w.load*Math.tanh(u*1.5)+
        q.water*1.8*u*Math.abs(u)
      const along = tire.fx-drag
      const left = along*sn + tire.fy*cs
      const front = along*cs - tire.fy*sn
      fx += c*left+s*front+w.load*q.nx
      fz += c*front-s*left+w.load*q.nz
      yawTorque += z*left-x*front
      pitchTorque -= front*.52
      rollTorque -= left*.52
    }

    const air = .44*this.speed
    this.vx += (fx-air*this.vx)*dt/this.mass
    this.vz += (fz-air*this.vz)*dt/this.mass
    this.vy += fy*dt/this.mass
    this.spin = clamp(this.spin+(yawTorque/this.inertia-.24*this.spin)*dt,5)
    if (!torque && this.speed < .11 && Math.abs(this.spin)<.09 && Math.abs(forward)<.11) {
      this.vx = this.vz = this.spin = 0
    }
    this.x += this.vx*dt
    this.z += this.vz*dt
    this.y += this.vy*dt
    this.yaw += this.spin*dt
    this.pitchRate += (pitchTorque/2150-this.pitchRate*1.6)*dt
    this.rollRate += (rollTorque/720-this.rollRate*1.8)*dt
    this.pitch = clamp(this.pitch+this.pitchRate*dt,.42)
    this.roll = clamp(this.roll+this.rollRate*dt,.35)
    if (this.hit.barrier(this,this.track.route)) this.damage.hit(this,this.hit)
    this.track.sample(this.x,this.z,this.center)
  }

  collide(other: CarPhysics) {
    if (this.hit.pair(this,other)) {
      this.damage.hit(this,this.hit,1,.5)
      other.damage.hit(other,this.hit,-1,.5)
    }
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
