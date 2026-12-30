import type { VehicleSpec } from './vehicleSpecs'
import type { Tire } from './tireModel'

const ratios = [3.24,3.46,2.17,1.56,1.19,.97,.79]
const finalDrive = 3.88
const rpmPerRad = 30/Math.PI
const clamp = (n:number, cap:number) => Math.max(-cap,Math.min(cap,n))
interface Wheel { tire:Tire; radius:number }
interface Pedals { gas:boolean; brake:boolean }

// Relative speed locks a preloaded clutch. TBR = (half+lock)/(half-lock).
function lockTorque(delta:number, torque:number, ratio:number) {
  const input = Math.abs(torque)
  const cap = 22 + .5*input*(ratio-1)/(ratio+1)
  return clamp(delta*12,cap)
}

export class Drivetrain {
  gear = 1
  rpm = 950
  boost = 0
  braking = false
  readonly torque = new Float64Array(4)
  private cooldown = 0
  private cut = 0
  private reverseHold = 0
  private limiter = false
  constructor(readonly profile:VehicleSpec) {}

  reset() {
    this.gear = 1
    this.rpm = 950
    this.boost = this.cooldown = this.cut = this.reverseHold = 0
    this.braking = this.limiter = false
    this.torque.fill(0)
  }

  private axle(i:number, torque:number, delta:number) {
    // Preload continues to dissipate slip on coast, only on driven axles.
    const driven = i===0 ? this.profile.bias>0 : this.profile.bias<1
    const correction = driven ? lockTorque(delta,torque,this.profile.turbo ? 3.4 : 2.7) : 0
    this.torque[i] = torque*.5-correction
    this.torque[i+1] = torque*.5+correction
  }

  step(dt:number, input:Pedals, forward:number, wheels:readonly Wheel[], power:number) {
    this.cooldown = Math.max(0,this.cooldown-dt)
    this.cut = Math.max(0,this.cut-dt)
    if (input.brake && !input.gas && Math.abs(forward)<.35) this.reverseHold+=dt
    else this.reverseHold=0
    if (this.reverseHold>.34) this.gear=0
    if (!this.gear && input.gas && forward>-.35) this.gear=1
    this.braking = this.gear ? input.brake : input.gas
    const throttle = !this.braking && (this.gear ? input.gas : input.brake)
    const fl=wheels[0]!.tire.omega, fr=wheels[1]!.tire.omega
    const rl=wheels[2]!.tire.omega, rr=wheels[3]!.tire.omega
    const f=(fl+fr)*.5, r=(rl+rr)*.5, bias=this.profile.bias
    const shaft=Math.abs(f*bias+r*(1-bias))
    const ratio=ratios[this.gear]!*finalDrive
    const wheelRpm=shaft*ratio*rpmPerRad
    const target=Math.max(throttle ? 1650 : 950,Math.min(8400,wheelRpm))
    // I*dOmega/dt = clutch damping * (target - Omega), exact fixed-step solution.
    const flywheel=this.profile.turbo ? .19 : .24
    this.rpm+=(target-this.rpm)*(1-Math.exp(-dt*2.65/flywheel))
    const roadRpm=Math.abs(forward)*ratio*rpmPerRad/wheels[0]!.radius
    if (this.gear && !this.cooldown) {
      if (this.gear<6 && this.rpm>6550 && roadRpm>5400) {
        this.gear++
        this.cut=.105
      } else if (this.gear>1 && this.rpm<2900 && roadRpm<3250) {
        this.gear--
        this.cut=.075
      }
      if (this.cut) this.cooldown=.46
    }
    const demand=this.profile.turbo && throttle && this.rpm>2500 ? 1 : 0
    this.boost+=(demand-this.boost)*(1-Math.exp(-dt/(demand ? .42 : .16)))
    if (this.rpm>=7450) this.limiter=true
    else if (this.rpm<7100) this.limiter=false
    const curve=(this.rpm-4300)/4300
    const peakTorque=145+this.profile.ratings[0]*2.1
    const engine=peakTorque*(1-.39*curve*curve)*(1+.23*this.boost)
    // Reduce runaway driven-wheel spin without assigning extra road grip.
    const slip=Math.max(0,wheelRpm-1.24*roadRpm-1400)
    const drive=throttle && !this.cut && !this.limiter ?
      (this.gear ? 1 : -1)*engine*ratio*.89*power/(1+slip*.001) : 0
    const transfer=bias>0 && bias<1 ?
      clamp(lockTorque(f-r,drive,2.2),Math.abs(drive)*Math.min(bias,1-bias)) : 0
    const front=drive*bias-transfer
    this.axle(0,front,fl-fr)
    this.axle(2,drive-front,rl-rr)
    return drive
  }
}
