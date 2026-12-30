import { normalized, peakMu, type Surface } from './surfaces'

const clamp = (x:number, limit:number) => Math.max(-limit,Math.min(limit,x))
const inertia = 1.65

// Contact drag is independent of the slip ellipse (rut work, rolling and water).
export function resistance(mat:Surface, load:number, sink:number, water:number, u:number, terrain:number) {
  const soft = 1 + (100-terrain)*.005
  return (mat.rollingResistance + sink*.86*soft)*load*Math.tanh(u*1.5)
    + (mat.sinkageDepth*1.7 + water*1.8)*u*Math.abs(u)
}

export class Tire {
  omega = 0
  angle = 0
  slipRatio = 0
  slipAngle = 0
  fx = 0
  fy = 0
  peak = 0
  private effectiveX = 0
  private effectiveY = 0

  reset() {
    this.angle = this.omega = this.slipRatio = this.slipAngle = 0
    this.effectiveX = this.effectiveY = this.fx = this.fy = this.peak = 0
  }

  step(dt:number, speed:number, lateral:number, radius:number, load:number,
    mat:Surface, water:number, torque:number, brake:number, stiffness=1) {
    const v = Math.abs(speed), denominator = Math.max(v,.8)
    const limit = this.peak = load*peakMu(mat,load,speed*speed+lateral*lateral,water)
    if (v<.008 && Math.abs(lateral)<.008 && Math.abs(this.omega)<.04 && !torque) {
      this.omega = this.slipRatio = this.slipAngle = 0
      this.effectiveX = this.effectiveY = this.fx = this.fy = 0
      return
    }

    // Exact relaxation over the distance travelled. Fade memory at walking
    // speed so a reversal cannot retain force from the previous direction.
    const retention = Math.min(1,v/3)*Math.exp(-v*dt/mat.relaxation)
    this.slipAngle = Math.atan2(lateral,Math.max(denominator,3.6))
    this.effectiveY += (1-retention)*(this.slipAngle-this.effectiveY)
    const y = -normalized(this.effectiveY*stiffness,mat)
    const memory = this.effectiveX*retention
    const free = this.omega + torque*dt/inertia
    const brakeStep = brake*dt/inertia
    const reaction = limit*radius*dt/inertia
    // Bound angular velocity with the two extremes of the friction torque.
    // Project onto the ellipse *inside* the solve to conserve wheel reaction.
    let lo = free-reaction, hi = free+reaction
    lo -= clamp(lo,brakeStep)
    hi -= clamp(hi,brakeStep)
    let w = 0, slip = 0, sx = 0, x = 0, scale = 1
    for (let i=0;i<15;i++) {
      w = (lo+hi)*.5
      const rim = w*radius
      slip = (rim-speed)/Math.max(denominator,Math.abs(rim))
      sx = memory+(1-retention)*slip
      x = normalized(sx,mat)
      const square = x*x+y*y
      scale = square>1 ? 1/Math.sqrt(square) : 1
      const drive = free-reaction*x*scale
      const residual = drive-clamp(drive,brakeStep)-w
      if (Math.abs(residual)<1e-6 || hi-lo<1e-6) break
      if (residual>0) lo=w
      else hi=w
    }
    this.omega = clamp(w,245)
    this.slipRatio = slip
    this.effectiveX = sx
    this.fx = limit*x*scale
    this.fy = limit*mat.lateral*y*scale
    this.angle = (this.angle+this.omega*dt)%(2*Math.PI)
  }
}
