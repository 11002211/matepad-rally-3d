import { Dynamics } from '../src/physics/dynamics'
import { Wheel, Contact } from '../src/physics/suspension'
import { profiles, type VehicleSpec } from '../src/physics/vehicleSpecs'
import { surfaces, peakMu, type SurfaceId } from '../src/physics/surfaces'
import { Tire, resistance } from '../src/physics/tireModel'
import { railHalfWidth, type BoundaryPoint } from '../src/physics/collision'

const dt=1/120
const rest={wheel:0,left:false,right:false,gas:false,brake:false,handbrake:false}
const braking={...rest,brake:true}
const all=Object.values(profiles)
function check(ok:boolean,message:string) {
  if (!ok) throw new Error(message)
}
class Road {
  constructor(public surface:SurfaceId='asphalt',public slope=0,public plane=1e5) {}
  sampleBarrier(x:number,_z:number,q:BoundaryPoint) {
    q.bx=-1
    q.bz=0
    q.barrier=this.plane-x
  }
  sample(x:number,z:number,q:Contact) {
    q.surface=this.surface
    q.y=this.slope*z
    q.ny=1/Math.sqrt(1+this.slope*this.slope)
    q.nz=-this.slope*q.ny
    this.sampleBarrier(x,z,q)
  }
}
function makeCar(profile:VehicleSpec,road:Road) {
  const wheels=[0,1,2,3].map(i=>new Wheel({x:i%2===0?.8:-.8,y:.33,z:i<2?1.3:-1.3},.33))
  const c=new Dynamics(profile,wheels,.9,2.2,road,{sensitivity:1,maxWheelAngleDeg:135})
  c.resetMotion(0,0,0)
  return c
}
function setSpeed(c:Dynamics,speed:number) {
  c.vx=speed*Math.sin(c.yaw)
  c.vz=speed*Math.cos(c.yaw)
  for (const w of c.wheels) w.tire.omega=speed/w.radius
}
function finite(c:Dynamics) {
  for (const x of [c.x,c.y,c.z,c.vx,c.vy,c.vz,c.pitch,c.roll,c.yaw,c.spin,c.rpm,c.speed]) {
    check(Number.isFinite(x),'Nonfinite body state')
  }
  for (const w of c.wheels) {
    check([w.load,w.tire.fx,w.tire.fy,w.tire.omega,w.sink].every(Number.isFinite),'Nonfinite wheel')
  }
}

let drift=0
for (const p of all) for (const slope of [0,.06]) {
  const c=makeCar(p,new Road('asphalt',slope))
  for (let i=0;i<600;i++) {
    c.integrate(dt,rest)
    finite(c)
    drift=Math.max(drift,Math.hypot(c.x,c.y,c.z))
  }
}
check(drift<.02,'Rest drift '+drift)
console.log('1. Standstill: 600 ticks x '+all.length+' profiles x 2 grades; nonfinite=0; max displacement='+drift.toFixed(6)+' m')

function stop(p:VehicleSpec,id:SurfaceId) {
  const c=makeCar(p,new Road(id))
  setSpeed(c,100/3.6)
  let drag=0, ticks=0
  for (;ticks<2400;ticks++) {
    c.integrate(dt,braking)
    finite(c)
    if (ticks===60) {
      for (const w of c.wheels) drag+=resistance(surfaces[id],w.load,w.sink,0,15,p.ratings[2])
    }
    if (c.speed===0) break
    check(c.vz>=0,'Brake reversal '+id)
  }
  check(ticks<2400 && c.z>0,'Failed stop '+id)
  return {distance:c.z,drag}
}
let compact='', minDrag=Infinity
for (const p of all) {
  const a=stop(p,'asphalt'), g=stop(p,'gravel'), m=stop(p,'mud'), s=stop(p,'snow')
  check(a.distance<g.distance && g.distance<s.distance && m.distance<=s.distance*1.03,
    'Stopping order: '+JSON.stringify({mass:p.mass,a,g,m,s}))
  minDrag=Math.min(minDrag,m.drag/s.drag)
  if (p===profiles.compact) compact=[a,g,m,s].map(x=>x.distance.toFixed(2)).join('/')
}
check(minDrag>1.15,'Insufficient mud drag '+minDrag)
console.log('2. 100-0 km/h: '+all.length+'/'+all.length+' passed; compact asphalt/gravel/mud/snow='+compact+' m; min mud/snow drag='+minDrag.toFixed(3)+'x')

let maxRatio=0, maxEllipse=0, samples=0
for (const mat of Object.values(surfaces)) for (const load of [800,3200,7500]) {
  for (const speed of [.25,12,33,50]) for (const water of [0,1]) {
    const tire=new Tire()
    for (let i=0;i<360;i++) {
      const angle=1.1*Math.sin(i*.081)
      const lateral=Math.tan(angle)*speed
      tire.omega=speed*(1+1.8*Math.cos(i*.13))/.33
      tire.step(dt,speed,lateral,.33,load,mat,water,i%2?1300:-800,0)
      const peak=load*peakMu(mat,load,speed*speed+lateral*lateral,water)
      const ratio=Math.hypot(tire.fx,tire.fy)/peak
      const ellipse=Math.hypot(tire.fx,tire.fy/mat.lateral)/peak
      check(Number.isFinite(ratio) && ratio<=1.05 && ellipse<=1+1e-10,'Combined slip')
      maxRatio=Math.max(maxRatio,ratio)
      maxEllipse=Math.max(maxEllipse,ellipse)
      samples++
    }
  }
}
check(maxRatio>.95,'Unexercised force limit')
console.log('3. Combined slip: '+samples+' samples; max force/peak='+maxRatio.toFixed(6)+'; max ellipse='+maxEllipse.toFixed(6))

function kinetic(c:Dynamics) {
  return .5*c.mass*(c.vx*c.vx+c.vz*c.vz)+.5*c.inertia*c.spin*c.spin
}
let worst=0, example='', impacts=0
for (const p of all) for (const deg of [12,30,45,70,90,125,160]) {
  const road=new Road('asphalt',0,10.5)
  const c=makeCar(p,road)
  const yaw=deg*Math.PI/180
  const extent=c.radius+(c.halfLength-c.radius)*Math.abs(Math.sin(yaw))
  c.resetMotion(road.plane-railHalfWidth-extent-.04,0,yaw)
  setSpeed(c,50)
  const before=kinetic(c)
  check(c.integrate(dt,rest),'Missed barrier')
  finite(c)
  const after=kinetic(c)
  check(after<=before,'Kinetic energy gain')
  check(c.hit.impulse>0,'Missing normal impulse')
  for (let i=0;i<120;i++) {
    const support=c.radius+(c.halfLength-c.radius)*Math.abs(Math.sin(c.yaw))
    const past=c.x+support-road.plane
    worst=Math.max(worst,past)
    check(past<=0,'Tunneled '+past)
    c.integrate(dt,rest)
    finite(c)
  }
  if (p===profiles.compact && deg===45) example=before.toFixed(1)+' -> '+after.toFixed(1)
  impacts++
}
console.log('4. Barrier 180 km/h: '+impacts+'/'+(7*all.length)+' finite, no energy gain; max crossing='+worst.toFixed(6)+' m; compact 45 deg KE='+example+' J')

// Contact recovery uses the same throttle and gearbox for all vehicles.
let clearTime=0
for (const profile of all) for (const axis of [-1,1]) {
  const road=new Road('asphalt',0,10.5)
  const car=makeCar(profile,road)
  car.resetMotion(road.plane-car.halfLength-railHalfWidth,0,Math.PI/2)
  const gas={...rest,gas:true,wheel:axis}
  let tick=0
  for (;tick<600 && road.plane-car.x<5;tick++) car.integrate(dt,gas)
  finite(car)
  check(tick<600,'Pinned against rail '+profile.mass)
  clearTime=Math.max(clearTime,tick*dt)
}
console.log('5. Pinned nose recovery: '+(all.length*2)+' tests; longest time to clear 5 m = '+clearTime.toFixed(3)+' s')
