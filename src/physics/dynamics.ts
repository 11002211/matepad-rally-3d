import { Aero } from './aero'
import { Impact, type Boundary } from './collision'
import { Drivetrain } from './drivetrain'
import { Contact, gravity, Suspension, type Wheel } from './suspension'
import { peakMu, surfaces } from './surfaces'
import { resistance } from './tireModel'
import type { VehicleSpec } from './vehicleSpecs'

export interface Controls {
  wheel:number; left:boolean; right:boolean; gas:boolean; brake:boolean; handbrake:boolean
}
interface Road extends Boundary {
  sample(x:number,z:number,out:Contact):void
}
interface Steering { sensitivity:number; maxWheelAngleDeg:number }
const clamp = (x:number, limit:number) => Math.max(-limit,Math.min(limit,x))

// Keep enough front lock for the tires to reach their working slip angle
// at speed. Both human and AI rack inputs use this same physical limit.
export const steeringLock=(speed:number)=>.56/(1+.0049*speed*speed)

// The model origin is the nominal ground point beneath the CG. +z is forward,
// +x left. Positive pitch raises the nose and positive roll raises the left.
export class Dynamics<W extends Wheel = Wheel> {
  readonly mass:number
  readonly inertia:number
  readonly spec:readonly number[]
  readonly aero:Aero
  readonly suspension:Suspension
  readonly drivetrain:Drivetrain
  readonly hit=new Impact()
  readonly center=new Contact()
  x=0; y=0; z=0
  vx=0; vy=0; vz=0
  yaw=0; spin=0
  pitch=0; roll=0
  pitchRate=0; rollRate=0
  steer=0; speed=0; wheelRotation=0
  grip=0
  private pinned=0
  private reverseOut=0
  private readonly escape={gas:false,brake:true}
  get rpm() { return this.drivetrain.rpm }
  get gear() { return this.drivetrain.gear }

  constructor(readonly profile:VehicleSpec, readonly wheels:W[], readonly radius:number,
    readonly halfLength:number, private road:Road, private steering:Steering) {
    this.mass=profile.mass
    this.inertia=profile.inertia
    this.spec=profile.ratings
    this.aero=new Aero(profile)
    this.drivetrain=new Drivetrain(profile)
    this.suspension=new Suspension(wheels,profile)
  }

  resetMotion(x:number,z:number,yaw:number) {
    this.x=x
    this.z=z
    this.yaw=yaw
    const s=Math.sin(yaw), c=Math.cos(yaw), q=this.center
    this.road.sample(x,z,q)
    this.y=q.y
    this.pitch=-(q.nz*c+q.nx*s)/q.ny
    this.roll=(q.nz*s-q.nx*c)/q.ny
    this.vx=this.vy=this.vz=this.speed=this.spin=0
    this.pitchRate=this.rollRate=this.steer=this.wheelRotation=0
    this.grip=surfaces[q.surface].D
    this.pinned=this.reverseOut=0
    this.drivetrain.reset()
    this.aero.update(0,0)
    for (let i=0;i<4;i++) {
      const w=this.wheels[i]!
      w.sink=w.steer=w.compression=w.rate=0
      w.load=w.preload
      w.tire.reset()
      w.x=x+c*w.rest.x+s*w.rest.z
      w.z=z-s*w.rest.x+c*w.rest.z
      this.road.sample(w.x,w.z,w.q)
    }
  }

  private sampleWheels(dt:number,s:number,c:number,forward:number,side:number) {
    for (let i=0;i<4;i++) {
      const w=this.wheels[i]!, q=w.q, x=w.rest.x, z=w.rest.z
      w.x=this.x+c*x+s*z
      w.z=this.z-s*x+c*z
      this.road.sample(w.x,w.z,q)
      const left=side+this.spin*z, front=forward-this.spin*x
      const groundV=-(q.nx*(left*c+front*s)+q.nz*(front*c-left*s))/q.ny
      w.compress(dt,this.speed,this.y+z*this.pitch+x*this.roll,
        groundV-this.vy-z*this.pitchRate-x*this.rollRate)
    }
    this.suspension.solve()
  }

  integrate(dt:number, input:Controls, power=1, pull=0) {
    const s=Math.sin(this.yaw), c=Math.cos(this.yaw)
    const forward=this.vx*s+this.vz*c, side=this.vx*c-this.vz*s
    const speed2=this.vx*this.vx+this.vz*this.vz
    this.speed=Math.sqrt(speed2)
    const axis=clamp(+input.left- +input.right+input.wheel,1)
    this.wheelRotation=axis*this.steering.maxWheelAngleDeg*Math.PI/180
    // If the nose is pinned and the driver is asking to turn out under
    // power, back out briefly using the regular gearbox. Lifting cancels.
    const inward=this.center.bx*s+this.center.bz*c
    const trapped=this.center.barrier<this.halfLength+.22 && inward<-.51
    const requested=input.gas && !input.brake && !input.handbrake && Math.abs(axis)>.24
    this.pinned=requested && trapped && this.speed<1.4 ? this.pinned+dt : 0
    if (!requested || inward>-.29 || this.center.barrier>6.4) this.reverseOut=0
    else if (this.pinned>.32 && !this.reverseOut) {
      this.reverseOut=2.35
      this.pinned=0
    }
    const backing=this.reverseOut>0
    if (backing) this.reverseOut=Math.max(0,this.reverseOut-dt)
    const lock=steeringLock(forward)
    const align=clamp(side/Math.max(8,this.speed),.2)
    const target=lock*clamp(axis*(backing ? -1 : 1)*this.steering.sensitivity,1)+align*.12*(1-Math.abs(axis))
    this.steer+=clamp((target-this.steer)*dt*(axis ? 8+.065*this.spec[3]! : 13),dt*1.85)
    // Progressively unload the driven tires at high lateral demand.
    const turn=Math.min(1,Math.abs(this.steer)*speed2/(this.suspension.base*14))
    const reserve=Math.max(0,Math.min(1,(this.speed-10)/12))
    const drive=this.drivetrain.step(dt,backing ? this.escape : input,forward,this.wheels,
      power*(1-reserve*turn*turn*(this.profile.bias>.7 ? .52 : .28)))
    this.sampleWheels(dt,s,c,forward,side)
    const roadPitch=-(this.center.nz*c+this.center.nx*s)/this.center.ny
    const aero=this.aero, axle=this.suspension
    aero.update(speed2,this.pitch-roadPitch)
    let fx=0, fz=0, fy=-this.mass*gravity-aero.front-aero.rear
    let yawTorque=0, rollTorque=0, pitchTorque=-aero.front*axle.front-aero.rear*axle.rear
    let normalLoad=0, capacity=0
    for (let i=0;i<4;i++) {
      const w=this.wheels[i]!, q=w.q, tire=w.tire, mat=surfaces[q.surface]
      const x=w.rest.x, z=w.rest.z
      const leftV=side+this.spin*z, frontV=forward-this.spin*x
      w.steer=i<2 ? this.steer+pull : 0
      const sn=Math.sin(w.steer), cs=Math.cos(w.steer)
      // Construct a unit tangent along the wheel heading, and its orthogonal
      // lateral tangent n × t. Work in the yaw frame to keep moment arms local.
      const nx=q.nx*c-q.nz*s, nz=q.nx*s+q.nz*c
      const slope=-(nx*sn+nz*cs)/q.ny
      const inv=1/Math.sqrt(1+slope*slope)
      const tx=sn*inv, ty=slope*inv, tz=cs*inv
      const lx=q.ny*tz-nz*ty, ly=nz*tx-nx*tz, lz=nx*ty-q.ny*tx
      const groundV=-(nx*leftV+nz*frontV)/q.ny
      const u=frontV*tz+leftV*tx+groundV*ty
      const v=frontV*lz+leftV*lx+groundV*ly
      const peak=w.load*peakMu(mat,w.load,u*u+v*v,q.water)
      // Service brake pressure tracks available contact torque. Handbrake
      // bypasses modulation so the rear wheels can still lock.
      const maxBrake=(i<2 ? 2060 : 1560)*this.mass/1320
      const service=this.drivetrain.braking ?
        (this.speed<2 ? maxBrake : Math.min(maxBrake,peak*w.radius*.96)) : 0
      const brake=service+(i>=2 && input.handbrake ? 2500 : 0)
      tire.step(dt,u,v,w.radius,w.load,mat,q.water,this.drivetrain.torque[i]!,brake,.86+.002*this.spec[1]!)
      const along=tire.fx-(w.load>0 ? resistance(mat,w.load,w.sink*(1-.36*q.packed),q.water,u,this.spec[2]!) : 0)
      const left=along*tx+tire.fy*lx+w.load*nx
      const front=along*tz+tire.fy*lz+w.load*nz
      const vertical=along*ty+tire.fy*ly+w.load*q.ny
      fx+=c*left+s*front
      fz+=c*front-s*left
      fy+=vertical
      yawTorque+=z*left-x*front
      pitchTorque+=z*vertical+front*this.profile.cg
      rollTorque+=x*vertical+left*this.profile.cg
      normalLoad+=w.load
      capacity+=peak*mat.lateral
    }
    this.grip=normalLoad>0 ? capacity/normalLoad : 0
    const grounded=Math.min(1,normalLoad/(this.mass*gravity))
    const air=aero.drag/Math.max(.001,this.speed)
    this.vx+=(fx-air*this.vx)*dt/this.mass
    this.vz+=(fz-air*this.vz)*dt/this.mass
    this.vy+=fy*dt/this.mass
    const assist=grounded*Math.min(1,this.speed/12)*(input.handbrake ? .12 : 1)
    const yawLimit=capacity/(this.mass*Math.max(6,this.speed))
    const desired=clamp(forward*this.steer/axle.base,yawLimit)
    const correction=(desired-this.spin)*(this.grip>1 ? 7.4 : 3.3)+align*3
    this.spin=clamp(this.spin+(yawTorque/this.inertia-.55*this.spin+assist*correction)*dt,4)
    if (!drive && this.speed<.8 && grounded>.45 && Math.abs(this.spin)<.12) {
      // Static contact can balance hill force up to the available traction.
      const stopping=this.drivetrain.braking || input.handbrake
      if ((this.speed<.055 || (stopping && this.speed<.18)) && fx*fx+fz*fz<=capacity*capacity*1.1) {
        this.vx=this.vz=this.spin=0
        for (let i=0;i<4;i++) this.wheels[i]!.tire.omega=0
      }
    }
    const oldX=this.x, oldZ=this.z, oldYaw=this.yaw
    this.x+=this.vx*dt
    this.z+=this.vz*dt
    this.y+=this.vy*dt
    this.yaw+=this.spin*dt
    this.pitchRate+=(pitchTorque/(this.inertia*.88)-this.pitchRate*1.6)*dt
    this.rollRate+=(rollTorque/(this.mass*.54)-this.rollRate*4.6)*dt
    this.pitch=clamp(this.pitch+this.pitchRate*dt,.42)
    this.roll=clamp(this.roll+this.rollRate*dt,.35)
    const touched=this.hit.barrier(this,this.road,oldX,oldZ,oldYaw)
    this.road.sample(this.x,this.z,this.center)
    this.speed=Math.sqrt(this.vx*this.vx+this.vz*this.vz)
    return touched
  }
}
