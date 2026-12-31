import { surfaces, type SurfaceId } from './surfaces'
import { Tire } from './tireModel'
import type { VehicleSpec } from './vehicleSpecs'

export const gravity = 9.81
const travel = .16

// Structural contact data shared with the track sampler. No renderer dependency.
export class Contact {
  y=0; nx=0; ny=1; nz=0
  distance=0; progress=0; barrier=0; bx=0; bz=0
  surface:SurfaceId='asphalt'
  water=0
  packed=0
}

export class Wheel {
  readonly q = new Contact()
  readonly tire = new Tire()
  x=0; z=0; sink=0; load=0; steer=0
  compression=0
  rate=0
  preload=0
  constructor(readonly rest:{x:number;y:number;z:number}, readonly radius:number) {}

  compress(dt:number, speed:number, height:number, velocity:number) {
    const mat=surfaces[this.q.surface]
    const loose=mat.sinkageDepth*Math.min(1,this.load/this.preload)*
      Math.min(1,.55+Math.abs(this.tire.slipRatio)*.9+.16/(1+speed))
    // Existing grooves have a lower, firmer floor. Account for the
    // displaced material once, then press into the remaining loose layer.
    const rut=loose*(1-.42*this.q.packed)+mat.sinkageDepth*.36*this.q.packed
    const change=(rut-this.sink)*(1-Math.exp(-dt*13))
    this.sink+=change
    this.compression=(this.q.y-this.sink-height)*this.q.ny
    this.rate=(velocity-change/dt)*this.q.ny
  }

  support(bar:number, scale:number) {
    const x=this.compression
    if (x<=-travel) {
      this.load=0
      return
    }
    const fraction=Math.min(1.5,Math.max(0,x/travel))
    const stop=Math.max(0,(fraction-.85)/.15)
    const spring=x*37000*(1+.65*fraction*fraction)+4800*stop*stop
    const bump=surfaces[this.q.surface].suspensionDamping
    const damper=this.rate*bump*(this.rate<0 ? 1.35 : 1)
    const force=this.preload*this.q.ny+scale*(spring+damper+bar)
    this.load=Math.max(0,Math.min(6*this.preload,force))
  }
}

export class Suspension {
  readonly front:number
  readonly rear:number
  readonly base:number
  private readonly scale:number
  private readonly frontBar:number
  private readonly rearBar:number

  constructor(private wheels:Wheel[], spec:VehicleSpec) {
    this.front=(wheels[0]!.rest.z+wheels[1]!.rest.z)*.5
    this.rear=(wheels[2]!.rest.z+wheels[3]!.rest.z)*.5
    this.base=Math.max(1,this.front-this.rear)
    const frontShare=Math.max(.35,Math.min(.65,-this.rear/this.base))
    for (let i=0;i<4;i++) {
      wheels[i]!.preload=.5*spec.mass*gravity*(i<2 ? frontShare : 1-frontShare)
    }
    this.scale=spec.mass/1320
    const stiffness=7200+spec.cg*5200
    this.frontBar=stiffness*(1.16-.21*spec.bias)
    this.rearBar=stiffness*(.83+.18*spec.bias)
  }

  solve() {
    this.axle(this.wheels[0]!,this.wheels[1]!,this.frontBar)
    this.axle(this.wheels[2]!,this.wheels[3]!,this.rearBar)
  }

  private axle(left:Wheel, right:Wheel, rate:number) {
    const difference=left.compression-right.compression
    const transfer=rate*Math.max(-travel,Math.min(travel,difference))
    left.support(transfer,this.scale)
    right.support(-transfer,this.scale)
  }
}
