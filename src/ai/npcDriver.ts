import type { CarPhysics, Controls } from '../physics/carPhysics'
import { peakMu, surfaces, type Surface } from '../physics/surfaces'
import { Sample } from '../terrain/route'
import type { Track } from '../terrain/trackBuilder'

// Cache only the road. Each driver calculates its own live speed envelope.
export function racingLine(track: Track) {
  const {count:n,rows,length} = track.route
  const ds = length/n, q = new Sample()
  const bend = new Float32Array(n), water = new Float32Array(n)
  const grade = new Float32Array(n), material = new Array<Surface>(n)
  for (let i=0;i<n;i++) {
    const a = rows[(i+n-2)%n]!, b = rows[(i+2)%n]!, p = rows[i]!
    bend[i] = (a.tz*b.tx-a.tx*b.tz)/(4*ds)
    track.sample(p.x,p.z,q)
    material[i] = surfaces[q.surface]
    grade[i] = (b.y-a.y)/(4*ds)
    water[i] = q.water
    for (let j=-1;j<=1;j+=2) {
      track.sample(p.x+j*p.tz*2,p.z-j*p.tx*2,q)
      if (q.water>water[i]!) {
        water[i]=q.water
        material[i]=surfaces.puddle
      }
    }
  }
  return {bend,material,water,grade,n,ds,rows}
}

export class NpcDriver {
  readonly input: Controls = {left:false,right:false,gas:false,brake:false,handbrake:false,wheel:0}
  private pace=0
  private nextPlan=0
  private readonly risk: number
  private readonly bias: number
  private readonly errors: number
  private stuck = 0
  private reverse = 0
  private mistake = 0
  private lane = 0
  private pass = 0
  private hold = 0
  constructor(readonly car: CarPhysics, private line: ReturnType<typeof racingLine>, slot:number) {
    const level = car.settings.gameplay.difficulty
    this.risk = ({competitive:.76,pro:.87,legend:.96}[level])*(1-slot*.012)
    this.errors = (.01+slot*.002)*(level==='legend' ? .15 : level==='pro' ? .5 : 1)
    this.bias = (slot-2)*.32
    this.lane = car.center.distance
  }

  // Backward integration of v² = vNext² + 2*a*ds. The horizon covers
  // stopping on ice. Replan at 20 Hz and steer at the full physics rate.
  private plan(i:number) {
    const {n,ds,bend,material,water,grade}=this.line
    const c=this.car, mass=c.mass, aero=c.aero
    const bias=c.drivetrain.profile.bias
    const vNow=c.speed*c.speed
    const horizon=Math.min(n-1,Math.ceil((65+vNow/3.6)/ds))
    const gravity=9.81, weight=mass*gravity
    const frontShare=-c.suspension.rear/c.suspension.base
    // Reserve some lateral authority on the driven axle for corner exit.
    const exitMargin=1-.09*Math.abs(bias-frontShare)
    const cl=aero.spec.clFront+aero.spec.clRear
    const liveLoad=weight+aero.front+aero.rear
    const liveCapacity=c.grip*liveLoad/mass
    let v2=3600
    for (let k=horizon;k>=0;k--) {
      const j=(i+k)%n, road=material[j]!
      const speed2=Math.min(v2,vNow+2*ds*k*6)
      const pressure=aero.pressureArea(speed2)
      const force=weight+pressure*cl
      const mu=peakMu(road,force*.25,speed2,water[j]!)
      const corner=mu*road.lateral*force/mass
      const lateral=(k<3 && liveCapacity>0 ? Math.min(liveCapacity,corner) : corner)*exitMargin
      const drag=pressure*aero.spec.cd
      const brake=(mu*force*.8*this.risk+drag)/mass+gravity*grade[j]!
      const limit=lateral/Math.max(.00025,Math.abs(bend[j]!))
      v2=Math.min(limit,v2+2*ds*Math.max(.35,brake),3600)
    }
    return Math.sqrt(v2)*this.risk
  }

  drive(dt:number, cars: CarPhysics[]) {
    const {car:c,input:u,line:{n,ds,bend,rows}} = this
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw)
    const i = Math.floor(c.center.progress*n)%n
    const look = 7+c.speed*.61
    const j = (i+Math.round(look/ds))%n, target = rows[j]!
    const offset = Math.round((23+c.speed*.75)/ds)
    const curve = bend[j]!*2-bend[(j+n-offset)%n]!-bend[(j+offset)%n]!
    let lane = this.bias+2.9*Math.tanh(curve*74)
    this.nextPlan-=dt
    if (this.nextPlan<=0) {
      this.pace=this.plan((i+2)%n)
      this.nextPlan+=.05
    }
    let pace=this.pace
    this.hold -= dt
    this.mistake -= dt
    if (Math.random()<this.errors*dt) this.mistake = .82
    if (this.mistake>0) { lane += 1.1; pace *= .9 }
    let left = true, right = true, nearest = 40
    let leader: CarPhysics | undefined
    for (let k=0;k<cars.length;k++) {
      const b = cars[k]!
      if (b===c || !b.model.visible) continue
      const x=b.x-c.x,z=b.z-c.z
      const along=x*s+z*co, side=x*co-z*s
      if (along> -7 && along<12 && Math.abs(side)>1.6) {
        if (side>0) left=false
        else right=false
        if (Math.abs(along)<5 && Math.abs(side)<3.6) lane=c.center.distance-Math.sign(side)*.9
      }
      if (along>0 && along<nearest && Math.abs(side)<2.6) {
        nearest=along
        leader=b
      }
    }
    if (leader && nearest<10+c.speed*.6) {
      const d = leader.center.distance
      if (this.hold<=0 && (leader.speed<c.speed+1 || nearest<9)) {
        const sign = left && (d<=0 || !right) ? 1 : right ? -1 : 0
        if (sign && Math.abs(d+sign*3.2)<5) {
          this.pass=d+sign*3.2
          this.hold=1.65
        }
      }
      if (nearest<7 || this.hold<=0) pace=Math.min(pace,Math.max(0,leader.speed+(nearest-7)*.8))
    }
    if (this.hold>0) lane=this.pass
    this.lane += Math.max(-dt*4,Math.min(dt*4,lane-this.lane))
    const dx=target.x+target.tz*this.lane-c.x, dz=target.z-target.tx*this.lane-c.z
    const side=dx*co-dz*s, ahead=dx*s+dz*co
    const error=Math.atan2(side,ahead)
    const correction=Math.max(-Math.PI/2,Math.min(Math.PI/2,error))
    const lock=.56/(1+.0085*c.speed*c.speed)
    u.wheel=Math.max(-1,Math.min(1,Math.atan2(5.6*Math.sin(correction),look)/lock))
    if (ahead<0) u.wheel=Math.sign(error)
    if (Math.abs(error)>.65 || Math.abs(c.center.distance)>5) pace=Math.min(pace,10)
    this.stuck=c.speed<1.1 || (c.center.barrier<1.7 && c.speed<4) ? this.stuck+dt : 0
    if (this.stuck>2 && this.reverse<=0) { this.reverse=1.7; this.stuck=0 }
    if (this.reverse>0) {
      this.reverse-=dt
      u.wheel=-Math.sign(error)
      u.gas=false
      u.brake=true
    } else {
      u.gas=!c.gear || c.speed<pace
      u.brake=!!c.gear && c.speed>pace+1.2 && c.speed>1
    }
  }
}
