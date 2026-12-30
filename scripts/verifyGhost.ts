// Standalone test: tsc --target ES2022 --module commonjs --moduleResolution node
// --skipLibCheck scripts/verifyGhost.ts --outDir /tmp/ghost-check
import { GhostLap, GhostRecorder, GhostStore, ghostHz, maxGhostChars,
  type Pose } from '../src/game/ghostSystem'
import { Leaderboards, type StorageLike } from '../src/game/leaderboards'

class Memory implements StorageLike {
  data=new Map<string,string>()
  getItem(key: string) { return this.data.get(key) ?? null }
  setItem(key: string,value: string) { this.data.set(key,value) }
}

function check(condition: unknown,message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const db=new Memory()
const origin={x:932.4,y:51.3,z:-280.24}
const current: Pose={x:0,y:0,z:0,yaw:0}
const output={...current}

// Exercise the full ±2,500 m envelope in each axis with a translated origin.
let maxError=0
const codec=new GhostRecorder(origin,'asti')
function testPose(i: number) {
  const t=i/2048
  current.x=origin.x+5000*t-2500
  current.y=origin.y+2500*Math.cos(t*5.3)
  current.z=origin.z+2500*Math.sin(t*8.1)
  current.yaw=(t*9-3)*Math.PI
}
testPose(0)
codec.start(current)
for (let i=1;i<=2048;i++) {
  testPose(i)
  codec.record(i/ghostHz,current)
}
const roundtrip=GhostLap.decode(codec.encode(2048/ghostHz))
check(roundtrip,'could not decode quantization test')
for (let i=0;i<=2048;i++) {
  testPose(i)
  check(roundtrip.pose(i/ghostHz,output),'missing decoded frame')
  const err=Math.hypot(output.x-current.x,output.y-current.y,output.z-current.z)
  maxError=Math.max(maxError,err)
  const a=output.yaw-current.yaw
  check(Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))<.00005,'yaw round-trip error')
}
check(maxError<=.15,'position tolerance exceeded')
console.log('PASS ±2500 m round trip | max 3D error '+maxError.toFixed(5)+' m (limit 0.15 m)')

// 9.1 km closed circuit. Yaw crosses the signed pi seam between samples.
const seconds=325, radius=9100/(2*Math.PI)
const recorder=new GhostRecorder(origin,'asti')
function step(t: number) {
  const theta=t/seconds*2*Math.PI
  current.x=origin.x+radius*Math.sin(theta)
  current.y=origin.y+76*Math.sin(5*theta)
  current.z=origin.z+radius*Math.cos(theta)
  current.yaw=Math.PI-.001+theta
}
step(0)
recorder.start(current)
for (let i=1;i<seconds*120;i++) {
  step(i/120)
  recorder.record(i/120,current)
}
step(seconds)
const text=recorder.encode(seconds,current)
check(text && /^[A-Za-z0-9+/]+={0,2}$/.test(text),'not Base64')
check(text.length<=32*1024,'normal lap size over target')
const careerGhost=new GhostStore('snowyMountain',false,db)
check(careerGhost.save(text),'save failed')
check(!new GhostStore('snowyMountain',true,db).load(),'ghost crossed modes')
check(!new GhostStore('mixedRally',false,db).load(),'ghost crossed tracks')
const lap=careerGhost.load()
check(lap && lap.count===1950 && lap.vehicle==='asti','frame count or vehicle mismatch')
check(lap.pose(1/12,output) && Math.abs(Math.abs(output.yaw)-Math.PI)<.003,'yaw wrap')
check(lap.pose(seconds,output) && !lap.pose(seconds+.01,output),'terminal pose')
console.log('PASS 9.1 km | 325 s × 6 Hz = '+lap.count+' frames | '+text.length+' Base64 bytes (limit 32768)')

const tooLong='A'.repeat(maxGhostChars+4)
check(!GhostLap.decode(tooLong) && !careerGhost.save(tooLong),'size guard failed')
check(!GhostLap.decode(text.slice(0,-4)) && !GhostLap.decode('%%%='),'accepted broken ghost')
check(careerGhost.load()?.count===1950,'overwrote valid ghost')
recorder.start(current)
recorder.record(1100,current)
check(!recorder.encode(1100),'truncated recording saved')
recorder.start(current)
current.x=origin.x+3277
recorder.record(.2,current)
check(!recorder.encode(.2),'wrapped Int16 coordinate')
const blocked: StorageLike={
  getItem(){throw new Error('SecurityError')},setItem(){throw new Error('QuotaExceededError')},
}
check(!new GhostStore('x',false,blocked).save(text),'denied write')
console.log('PASS '+tooLong.length+' bytes rejected (cap 65536) | truncation, overflow and quota guards')

const career=new Leaderboards('snowyMountain',false,db)
const test=new Leaderboards('snowyMountain',true,db)
for (const total of [924,810,855,1003,815,900,873]) {
  check(career.submit('Compact',total,260),'race save')
}
check(test.submit('Asti',701,207),'test race save')
check(career.saveBest('Compact',260,[86,177,260]),'split save')
check(!career.saveBest('Compact',263,[87,182,263]),'slower lap replaced PB')
check(test.saveBest('Asti',207,[60,126,207]),'test split save')
check(test.best()?.time===207 && career.best()?.splits[1]===177,'split isolation')
const totals=career.top().map(r=>r.total).join(', ')
check(totals==='810, 815, 855, 873, 900' && test.top().length===1,'ranking or mode isolation')
check(!new Leaderboards('mixedRally',false,db).top().length,'track isolation')
check(!new Leaderboards('x',true,blocked).submit('Asti',701,207),'quota handling')
console.log('PASS Top 5 ['+totals+'] s | Test Mode [701] s | independent track, ghost and split records')
