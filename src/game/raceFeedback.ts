import type { Group, Scene } from 'three'
import { vehicleName, type GarageId } from '../config/economy'
import { GhostCar } from './ghostCar'
import { Leaderboards } from './leaderboards'
import { gates, type RaceManager } from './raceManager'

export class RaceFeedback {
  readonly records: Leaderboards
  readonly ghost: GhostCar
  private readonly splits=new Float64Array(3)
  private readonly benchmark=new Float64Array(3)
  private readonly name:string
  private pb=Infinity
  private start=0
  private gate=-1
  private complete=false
  sector=0
  delta=NaN
  expires=0
  newBest=false
  recordsSaved=true

  constructor(readonly race:RaceManager,id:GarageId,catalog:(id:GarageId)=>Group,world:Scene) {
    const car=race.player.car, route=car.track.route
    const test=car.settings.testMode
    this.name=vehicleName(id)
    this.records=new Leaderboards(route.id,test)
    const best=this.records.best()
    this.pb=best?.time ?? Infinity
    this.benchmark.fill(NaN)
    if (best?.splits.length===3) this.benchmark.set(best.splits)
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity,low=Infinity,high=-Infinity
    for (const row of route.rows) {
      l=Math.min(l,row.x)
      r=Math.max(r,row.x)
      b=Math.min(b,row.z)
      t=Math.max(t,row.z)
      low=Math.min(low,row.y)
      high=Math.max(high,row.y)
    }
    const origin={x:(l+r)/2,y:(low+high)/2,z:(b+t)/2}
    this.ghost=new GhostCar(route.id,test,origin,id,catalog,world)
    this.ghost.visible=car.settings.gameplay.ghostCar
  }

  // Called after the ordered gate solver. Split deltas are cumulative,
  // compared against a single complete clean lap including its finish.
  update() {
    const race=this.race, p=race.player
    if (this.complete || !p.next) return
    const gate=p.next-1
    if (!p.valid) this.ghost.invalidate()
    if (gate!==this.gate) {
      this.gate=gate
      if (gate>0 && gate%(gates/3)===0) {
        const end=gate%gates===0
        const elapsed=p.crossing-this.start
        const i=(gate/(gates/3)-1)%3
        const clean=end ? p.lastValid : p.valid
        this.splits[i]=elapsed
        this.sector=i+1
        this.delta=clean ? elapsed-this.benchmark[i]! : NaN
        this.expires=race.time+3.25
        if (end && clean && elapsed<this.pb) {
          this.pb=elapsed
          this.benchmark.set(this.splits)
          this.newBest=true
          const stored=this.records.saveBest(this.name,elapsed,this.splits)
          const replay=this.ghost.save(elapsed)
          this.recordsSaved &&= stored && replay
        }
      }
      if (race.finished) {
        this.complete=true
        this.ghost.visible=false
        if (!p.recovered) {
          const saved=this.records.submit(this.name,p.finish,p.best)
          this.recordsSaved &&= saved
        }
        return
      }
      if (gate%gates===0) {
        this.start=p.start
        this.ghost.start(p.car)
      }
    }
    this.ghost.update(race.time-this.start,p.car)
  }

  gap() {
    const {player,order,time,position}=this.race
    if (time<0 || !player.next) return 'ON GRID'
    if (position===1) {
      const behind=order[1]!
      return 'LEADER   −'+player.gapTo(behind.distance,time).toFixed(1)+'s'
    }
    const ahead=order[position-2]!
    return 'P'+(position-1)+' AHEAD   +'+ahead.gapTo(player.distance,time).toFixed(1)+'s'
  }
}
