// All keys are per circuit and per ruleset. Storage access can be denied at
// either property lookup or get/set time (private tabs, sandboxed WebViews).
export interface StorageLike {
  getItem(k: string): string | null
  setItem(k: string,v: string): void
}

function browserStorage(): StorageLike | undefined {
  try { return globalThis.localStorage } catch { return undefined }
}

export class TrackStorage {
  private readonly prefix: string

  constructor(track: string,test: boolean,private readonly store: StorageLike | undefined=browserStorage()) {
    this.prefix='matepad-rally:v1:'+(test ? 'test:' : 'career:')+track+':'
  }

  read(key: string) {
    try { return this.store?.getItem(this.prefix+key) ?? null } catch { return null }
  }

  write(key: string,value: string) {
    try {
      if (!this.store) return false
      this.store.setItem(this.prefix+key,value)
      return true
    } catch { return false }
  }

  json(key: string): unknown {
    const raw=this.read(key)
    if (!raw || raw.length>8192) return null
    try { return JSON.parse(raw) } catch { return null }
  }
}

export interface Result {
  vehicle: string
  total: number
  bestLap: number
}

export interface PersonalBest {
  vehicle: string
  time: number
  splits: number[]
}

function name(value: unknown): value is string {
  return typeof value==='string' && value.length<=80 && value.trim().length>0
}

function seconds(n: unknown): n is number {
  return typeof n==='number' && Number.isFinite(n) && n>0
}

function result(value: unknown): value is Result {
  if (!value || typeof value!=='object') return false
  const r=value as Result
  return name(r.vehicle) && seconds(r.total) && seconds(r.bestLap) && r.total>=r.bestLap
}

function validBest(value: unknown): value is PersonalBest {
  if (!value || typeof value!=='object') return false
  const b=value as PersonalBest
  return name(b.vehicle) && seconds(b.time) && Array.isArray(b.splits) &&
    b.splits.length>0 && b.splits.length<=64 &&
    b.splits.every(n=>Number.isFinite(n) && n>=0 && n<=b.time+.00001)
}

const compare=(a: Result,b: Result)=>a.total-b.total || a.bestLap-b.bestLap

export class Leaderboards {
  private readonly storage: TrackStorage

  constructor(track: string,test: boolean,store?: StorageLike) {
    this.storage=new TrackStorage(track,test,store)
  }

  top(): Result[] {
    const rows=this.storage.json('races')
    return Array.isArray(rows) ? rows.filter(result).sort(compare).slice(0,5) : []
  }

  submit(vehicle: string,total: number,bestLap: number) {
    const item={vehicle,total,bestLap}
    if (!result(item)) return false
    const rows=this.top()
    rows.push(item)
    rows.sort(compare)
    if (rows.length>5 && rows.pop()===item) return true
    return this.storage.write('races',JSON.stringify(rows))
  }

  // A clean lap can set a split benchmark even if the player later retires,
  // disables ghost display, or lacks enough free space for the pose stream.
  best(): PersonalBest | null {
    const record=this.storage.json('lap')
    return validBest(record) ? record : null
  }

  saveBest(vehicle: string,time: number,splits: ArrayLike<number>) {
    const next={vehicle,time,splits:Array.from(splits)}
    if (!validBest(next) || (this.best()?.time ?? Infinity)<=time) return false
    return this.storage.write('lap',JSON.stringify(next))
  }
}
