import { defaultRace } from '../config/modes'
import { podiumCredits } from '../config/economy'
import { saveCareer, type Career } from '../config/settings'
import type { CarPhysics } from '../physics/carPhysics'

export const gates = 12
const bins=512
class Entry {
  distance: number
  previous: number
  next = 0
  crossing = 0
  valid = true
  lastValid = false
  recovered = false
  private readonly passage = new Float64Array(defaultRace.laps*bins+1).fill(-1)
  // Retrieve the instant this car covered another entry's distance. Between
  // two stamps, interpolate through the current partial interval as well.
  gapTo(distance:number,time:number) {
    const index=Math.floor(distance*bins)
    const from=this.passage[index] ?? -1
    if (from<0) return Math.max(0,this.distance-distance)*this.car.track.route.length/Math.max(8,this.car.speed)
    const next=this.passage[index+1] ?? -1
    const end=next<0 ? this.distance*bins : index+1
    const duration=(next<0 ? time : next)-from
    return Math.max(0,time-from-duration*(distance*bins-index)/Math.max(.000001,end-index))
  }
  laps = 0
  start = 0
  best = Infinity
  finish = Infinity
  constructor(readonly car:CarPhysics) {
    this.previous = car.center.progress
    this.distance = this.previous-1
  }
  advance(time:number,dt:number) {
    const p=this.car.center.progress
    const diff=p-this.previous
    const delta=diff-Math.round(diff)
    this.previous=p
    // Discontinuous changes cannot validate a checkpoint.
    if (Math.abs(delta)*this.car.track.route.length>4) {
      this.valid=false
      this.recovered=true
      return
    }
    const before=this.distance
    this.distance+=delta
    const bin=Math.floor(before*bins)+1
    if (bin>=0 && this.distance*bins>=bin && this.passage[bin]!<0)
      this.passage[bin]=time-dt*(this.distance-bin/bins)/delta
    const gate=this.next/gates
    if (before>=gate || this.distance<gate) return
    const crossing=time-dt*(this.distance-gate)/delta
    this.crossing=crossing
    if (this.next%gates===0) {
      if (this.next>0) {
        this.lastValid=this.valid
        if (this.valid) this.best=Math.min(this.best,crossing-this.start)
        this.laps++
        if (this.laps===defaultRace.laps) this.finish=crossing
      }
      this.valid=true
      this.start=crossing
    }
    this.next++
  }
}

export class RaceManager {
  readonly entries: Entry[]
  readonly player: Entry
  readonly order: Entry[]
  time = -3
  wrong = 0
  reward = 0
  saved = true
  complete = false
  constructor(cars:CarPhysics[], private career:Career) {
    this.entries=cars.map(c=>new Entry(c))
    this.player=this.entries[0]!
    this.order=this.entries.slice().reverse()
  }
  get finished() { return this.player.finish!==Infinity }
  get position() { return this.order.indexOf(this.player)+1 }

  recover() {
    if (this.time<0 || this.finished) return
    const a=this.player, n=a.car.track.route.count
    const row=Math.floor(a.previous*n)%n
    const r=a.car.track.route.rows[row]!
    let lane=0
    // Recover on the same cross-section without materializing inside a rival.
    for (let attempt=0;attempt<7;attempt++) {
      lane=(attempt%2 ? 1 : -1)*Math.ceil(attempt/2)*2.8
      let free=true
      for (let i=1;i<this.entries.length;i++) {
        const other=this.entries[i]!.car
        if (!other.model.visible) continue
        const x=other.x-r.x, z=other.z-r.z
        if (Math.abs(x*r.tx+z*r.tz)<5 && Math.abs(x*r.tz-z*r.tx-lane)<2.7) free=false
      }
      if (free) break
      if (attempt===6) return
    }
    a.valid=false
    a.recovered=true
    a.car.reset(row,lane,false)
    const delta=a.car.center.progress-a.previous
    a.distance+=delta-Math.round(delta)
    a.previous=a.car.center.progress
    this.wrong=0
  }

  update(dt:number) {
    const firstFinish=!this.finished
    let active=0
    for (let i=0;i<this.entries.length;i++) {
      const e=this.entries[i]!
      if (e.finish!==Infinity) continue
      e.advance(this.time,dt)
      if (e.finish===Infinity) active++
      else if (i) e.car.model.visible=false
    }
    for (let i=1;i<this.order.length;i++) {
      const e=this.order[i]!
      let j=i
      while (j>0) {
        const prev=this.order[j-1]!
        if (prev.finish<e.finish || (prev.finish===e.finish && prev.distance>=e.distance)) break
        this.order[j]=prev
        j--
      }
      this.order[j]=e
    }
    const c=this.player.car
    const r=c.track.route.rows[Math.floor(c.center.progress*c.track.route.count)]!
    this.wrong=c.vx*r.tx+c.vz*r.tz< -2 ? this.wrong+dt : 0
    if (this.wrong>.7 && this.player.next && !this.finished) {
      this.player.valid=false
      this.player.recovered=true
    }
    if (firstFinish && this.finished && !c.settings.testMode) {
      const rank=this.position
      this.reward=rank===1 || rank===2 || rank===3 ? podiumCredits[rank] : 0
      this.career.credits+=this.reward
      this.saved=saveCareer(c.settings,this.career)
    }
    this.complete=active===0 || this.time-this.player.finish>120
  }
}
