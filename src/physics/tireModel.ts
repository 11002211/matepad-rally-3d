import type { Surface } from './surfaces'

const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit,x))
const magic = (s: number, stiffness: number) => Math.sin(1.48 * Math.atan(stiffness*s))

export class Tire {
  omega = 0
  angle = 0
  slipRatio = 0
  slipAngle = 0
  fx = 0
  fy = 0

  // Solve wheel inertia and the tire reaction together. At walking speed the
  // explicit tire stiffness would reverse the contact velocity every tick.
  step(dt: number, speed: number, lateral: number, radius: number, load: number,
    surface: Surface, water: number, torque: number, brake: number, stiffness=1) {
    const v = Math.abs(speed)
    const regular = Math.sqrt(speed*speed + 2.25)
    const grip = 1 - water*surface.aquaplaneFactor*Math.min(1,speed*speed/900)
    const limit = load*surface.friction*grip*clamp(1.08-.08*load/3200,1.1)
    const inertia = 1.65
    const free = this.omega + torque*dt/inertia
    const resistance = brake*dt/inertia
    const reaction = limit*radius*dt/inertia
    // Static brake reaction cannot drive a wheel backwards.
    let lo = free-reaction-resistance, hi = free+reaction+resistance
    let w = 0
    for (let i = 0; i < 14; i++) {
      w = (lo+hi)*.5
      const slip = (w*radius-speed)/Math.max(regular,Math.abs(w*radius))
      const drive = free-reaction*magic(slip,10)
      const result = drive-clamp(drive,resistance)
      if (result > w) lo = w
      else hi = w
    }
    this.omega = Math.abs(w)<.004 ? 0 : w
    this.slipRatio = (this.omega*radius-speed)/Math.max(regular,Math.abs(this.omega*radius))
    this.slipAngle = Math.atan2(lateral,Math.max(regular,2.8))
    this.fx = limit*magic(this.slipRatio,10)
    this.fy = -limit*Math.tanh(this.slipAngle*stiffness*(surface.friction > 1 ? 14 : 10))
    const magnitude = Math.sqrt(this.fx*this.fx + this.fy*this.fy)
    if (magnitude > limit) {
      this.fx *= limit/magnitude
      this.fy *= limit/magnitude
      this.omega += (limit*magic(this.slipRatio,10)-this.fx)*radius*dt/inertia
    }
    this.omega = clamp(this.omega,245)
    this.angle = (this.angle+this.omega*dt) % (Math.PI*2)
    if (v < .02 && Math.abs(lateral)<.02 && !torque) {
      this.omega = this.fx = this.fy = 0
    }
  }
}
