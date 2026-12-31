import { steeringLock } from '../physics/dynamics'
import type { CarPhysics, Controls } from '../physics/carPhysics'
import { peakMu, surfaces, type Surface } from '../physics/surfaces'
import { Sample } from '../terrain/route'
import type { Track } from '../terrain/trackBuilder'

// Cache only the road. Each driver calculates its own live speed envelope.
export function racingLine(track: Track) {
  const {count:n,rows,length} = track.route
  const ds = length/n, q = new Sample()
  const bend = new Float32Array(n), water = new Float32Array(n)
  const drySide = new Float32Array(n)
  const grade = new Float32Array(n), material = new Array<Surface>(n)
  for (let i=0;i<n;i++) {
    const a = rows[(i+n-2)%n]!, b = rows[(i+2)%n]!, p = rows[i]!
    bend[i] = (a.tz*b.tx-a.tx*b.tz)/(4*ds)
    track.sample(p.x,p.z,q)
    const base=surfaces[q.surface==='puddle' ? track.route.layout.bands[Math.round(track.route.band(i/n))%track.route.layout.bands.length]![1] : q.surface]
    grade[i] = (b.y-a.y)/(4*ds)
    const mid=q.water
    track.sample(p.x+2.7*p.tz,p.z-2.7*p.tx,q)
    const l=q.water
    track.sample(p.x-2.7*p.tz,p.z+2.7*p.tx,q)
    const r=q.water
    drySide[i]=Math.sign(r-l)*Math.max(mid,r,l)*4.1
    // A short wet patch affects only part of the axle footprint.
    water[i]=Math.min(mid,(l+r)*.5)*.48
    material[i]=water[i]!>0 ? surfaces.puddle : base
  }
  return {bend,drySide,material,water,grade,n,ds,rows}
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
  private pass: CarPhysics | undefined
  private passLane=0
  private passTime=0
  private cooldown=0
  private readonly headway: number
  private launch: number
  private readonly column: number
  private rollout=0
  private trafficLimit=60
  private blocked=false
  constructor(readonly car: CarPhysics, private line: ReturnType<typeof racingLine>, slot:number) {
    const level = car.settings.gameplay.difficulty
    this.risk = ({competitive:.905,pro:.954,legend:.993}[level])*(1-slot*.004)
    this.errors = (.006+slot*.001)*(level==='legend' ? .15 : level==='pro' ? .5 : 1)
    this.bias = (slot-2)*.32
    this.column=this.lane=car.center.distance
    // Drivers react independently to the green lights. No race position,
    // time deficit or player speed multiplier enters the speed plan.
    this.launch=.085+.036*((slot*3+1)%5)+(1-this.risk)*.29
    this.headway=.16+(1-this.risk)*.64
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
    // At near-limit entry speeds reserve more tire force for trail
    // braking. Late straight-line stops can cost seconds on the outside rail.
    const braking=.87-.1*Math.max(0,Math.min(1,(this.risk-.91)/.058))
    let v2=6400
    for (let k=horizon;k>=0;k--) {
      const j=(i+k)%n, road=material[j]!
      const speed2=Math.min(v2,vNow+2*ds*k*6)
      const pressure=aero.pressureArea(speed2)
      const force=weight+pressure*cl
      const mu=peakMu(road,force*.25,speed2,water[j]!)
      const corner=mu*road.lateral*force/mass
      const lateral=(k<3 && liveCapacity>0 ? Math.min(liveCapacity,corner) : corner)*exitMargin
      const drag=pressure*aero.spec.cd
      // The speed envelope is scaled by risk below. Keep enough friction
      // for simultaneous braking and steering even at the highest setting.
      const margin=Math.min(1,(mu<.4 ? .801 : mu<.78 ? .826 : mu<1 ? .874 : .962)/this.risk)
      const reserve=(mu<.52 ? .81 : 1)*margin*margin
      const brake=(mu*force*braking*this.risk*reserve+drag)/mass+gravity*grade[j]!
      const limit=lateral*reserve/Math.max(.00025,Math.abs(bend[j]!))
      v2=Math.min(limit,v2+2*ds*Math.max(.35,brake),6400)
    }
    return Math.sqrt(v2)*this.risk
  }

  // Wrap in route coordinates to avoid aiming through a neighboring hairpin
  // or losing sight of the car in front at the start/finish seam.
  private separation(b: CarPhysics) {
    const dp=b.center.progress-this.car.center.progress
    return (dp-Math.round(dp))*this.line.n*this.line.ds
  }

  private forward(b: CarPhysics) {
    const r=this.line.rows[Math.floor(b.center.progress*this.line.n)]!
    return b.vx*r.tx+b.vz*r.tz
  }

  private drift(b: CarPhysics) {
    const r=this.line.rows[Math.floor(b.center.progress*this.line.n)]!
    return Math.min(1.1,Math.max(-1.1,(b.vx*r.tz-b.vz*r.tx)*.62))
  }

  // Test both the entry corridor and the projected adjacent lane. A rival
  // closing from behind can veto the move before it reaches our rear axle.
  private open(cars: CarPhysics[],leader: CarPhysics,lane: number,speed: number) {
    const c=this.car
    if (Math.abs(lane)>4.02) return false
    for (let k=0;k<cars.length;k++) {
      const b=cars[k]!
      if (b===c || b===leader || !b.model.visible) continue
      const gap=this.separation(b)
      if (Math.abs(gap)>65) continue
      const relative=this.forward(b)-speed
      const d=b.center.distance
      const drift=this.drift(b)
      for (let j=1;j<=4;j++) {
        const t=j*.35
        const along=gap+relative*t
        const across=d+drift*Math.min(1,t/.62)
        const planned=c.center.distance+(lane-c.center.distance)*Math.min(1,t)
        if (Math.abs(along)<6.8 && Math.abs(across-planned)<c.radius+b.radius+.63) return false
      }
    }
    return true
  }

  private traffic(dt: number,cars: CarPhysics[],line: number) {
    const c=this.car, d=c.center.distance, speed=this.forward(c)
    let low=-4.1, high=4.1, nearest=60
    let leader: CarPhysics | undefined
    this.cooldown-=dt
    this.passTime-=dt
    if (this.pass && (!this.pass.model.visible || this.separation(this.pass)<-7 ||
      this.separation(this.pass)>39 || this.passTime<=0)) {
      this.pass=undefined
      this.cooldown=.62
    }
    for (let k=0;k<cars.length;k++) {
      const b=cars[k]!
      if (b===c || !b.model.visible) continue
      const along=this.separation(b)
      if (along< -35 || along>55) continue
      const future=along+(this.forward(b)-speed)*.72
      const side=b.center.distance-d
      const projected=b.center.distance+this.drift(b)
      const margin=c.radius+b.radius+.57
      // Respect overlap even during a committed pass. Protect the adjacent
      // car's racing room before returning to the normal apex trajectory.
      if (Math.max(along,future)>-6.4 && Math.min(along,future)<7.8 && Math.abs(side)>1.42) {
        if (side>0) high=Math.min(high,Math.min(b.center.distance,projected)-margin)
        else low=Math.max(low,Math.max(b.center.distance,projected)+margin)
      }
      if (along<=0 || along>=nearest) continue
      if (Math.abs(side)<margin || Math.abs(projected-d)<margin) {
        nearest=along
        leader=b
      }
    }
    this.trafficLimit=81
    this.blocked=false
    if (leader) {
      const front=this.forward(leader), closing=Math.max(0,speed-front)
      const space=c.halfLength+leader.halfLength
      const free=nearest-space
      if (!this.pass && this.cooldown<=0 && nearest<12+.39*c.speed+closing*1.6 &&
        (closing>.45 || free<4) && (speed>1.2 || front<.5)) {
        const center=leader.center.distance+this.drift(leader)*.55
        const width=leader.radius+c.radius+.98
        const preferred=d*.63+line*.37>center ? 1 : -1
        for (let k=0;k<2;k++) {
          const lane=center+preferred*(k ? -width : width)
          if (lane<low || lane>high || !this.open(cars,leader,lane,speed)) continue
          this.pass=leader
          this.passLane=lane
          this.passTime=4.3
          break
        }
        this.cooldown=.22
      }
      // Brake against projected closing distance until physically clear.
      const passing=this.pass===leader
      const buffer=.83+Math.max(0,speed)*(passing ? .08 : this.headway)
      const stopping=closing*closing/(2*Math.max(2.1,c.grip*7.25))
      const safe=front+(free-buffer-stopping)*.95
      this.trafficLimit=Math.max(0,safe)
      this.blocked=front<1.2 && free<2
      if (passing && this.blocked && free>.84) this.trafficLimit=Math.max(1.35,this.trafficLimit)
    }
    const wanted=this.pass ? this.passLane : line
    if (low>high) return Math.max(-4,Math.min(4,d))
    return Math.max(low,Math.min(high,wanted))
  }

  drive(dt:number, cars: CarPhysics[]) {
    const {car:c,input:u,line:{n,ds,bend,rows}} = this
    if (this.launch>0) {
      this.launch-=dt
      return
    }
    const s=Math.sin(c.yaw), co=Math.cos(c.yaw)
    const progress=c.center.progress*n
    const i=Math.floor(progress)%n
    const look=6.8+c.speed*.621
    const aim=progress+look/ds
    const j=Math.floor(aim)%n, f=aim-Math.floor(aim)
    const a=rows[j]!, b=rows[j+1]!
    const offset=Math.round((23+c.speed*.68)/ds)
    const curve=bend[j]!*2-bend[(j+n-offset)%n]!-bend[(j+offset)%n]!
    const loose=c.center.surface==='mud' || c.center.surface==='ice' || c.center.surface==='snow'
    let lane=this.bias+(loose ? 1.55 : 2.65)*Math.tanh(curve*74)
    let dry=0
    for (let k=0;k<8;k++) dry+=this.line.drySide[(j+k)%n]!
    // Avoid stacking a full avoidance swerve on top of a committed apex.
    const room=Math.max(0,1-Math.abs(bend[j]!)*98)
    lane+=room*Math.max(-2.48,Math.min(2.48,dry*.145))
    lane=Math.max(-2.96,Math.min(2.96,lane))
    // A measured rollout avoids immediately crossing the other grid column
    // on low-grip uphill starts. Release with distance, not a race timer.
    if (this.rollout<32) {
      this.rollout+=c.speed*dt
      lane=this.column+(lane-this.column)*Math.min(1,Math.max(0,(this.rollout-6)/26))
    }
    this.nextPlan-=dt
    if (this.nextPlan<=0) {
      this.pace=this.plan((i+2)%n)
      this.nextPlan+=.05
    }
    let pace=this.pace
    this.mistake-=dt
    if (Math.random()<this.errors*dt) this.mistake=.82
    if (this.mistake>0) { lane+=1.1; pace*=.96 }
    lane=this.traffic(dt,cars,lane)
    pace=Math.min(pace,this.trafficLimit)
    const shift=dt*(loose ? 1.86 : 3.22)
    this.lane+=Math.max(-shift,Math.min(shift,(lane-this.lane)*dt*5))
    // Interpolate the look point at the exact preview distance. Steering
    // thus changes continuously as the car advances from one route row.
    const dx=a.x+(b.x-a.x)*f+(a.tz+(b.tz-a.tz)*f)*this.lane-c.x
    const dz=a.z+(b.z-a.z)*f-(a.tx+(b.tx-a.tx)*f)*this.lane-c.z
    const side=dx*co-dz*s, ahead=dx*s+dz*co
    const error=Math.atan2(side,ahead)
    const correction=Math.max(-Math.PI/2,Math.min(Math.PI/2,error))
    const lock=steeringLock(c.speed)
    // Feed forward the lateral tire slip required by the next section of
    // road. A pure heading controller otherwise runs wide on ice at speed.
    const turn=(bend[i]!+bend[j]!)*.5
    const slip=.0035*turn*c.speed*c.speed/Math.max(c.grip,.2)
    const steer=Math.atan2(5.6*Math.sin(correction),look)+Math.max(-.042,Math.min(.042,slip))
    u.wheel=Math.max(-1,Math.min(1,steer/lock))
    if (ahead<0) u.wheel=Math.sign(error)
    if (Math.abs(error)>.65 || Math.abs(c.center.distance)>5) pace=Math.min(pace,10)
    // Slow forward motion in mud still counts as progress. Never reverse
    // into a live queue merely because the next driver has stopped.
    const stalled=c.speed<.27 || (c.center.barrier<1.7 && c.speed<4)
    this.stuck=!this.blocked && stalled ? this.stuck+dt : 0
    if (this.stuck>2 && this.reverse<=0) { this.reverse=1.7; this.stuck=0 }
    if (this.reverse>0) {
      this.reverse-=dt
      u.wheel=-Math.sign(error)
      u.gas=false
      u.brake=true
    } else {
      u.gas=!c.gear || c.speed<pace-(u.gas ? 0 : .26)
      u.brake=!!c.gear && c.speed>pace+(u.brake ? .5 : 1.2) && c.speed>1
    }
  }
}
